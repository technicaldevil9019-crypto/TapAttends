import crypto from 'node:crypto';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { dailyAttendance, nfcCards, students, systemSettings } from '../db/schema.ts';
import {
  formatDisplayDate,
  formatIstDateFromTimestamp,
  getKolkataNow,
  getPastKolkataDates,
  type WindowState,
} from './time.ts';

export type ScanOutcomeCode =
  | 'PRESENT'
  | 'ALREADY_PRESENT'
  | 'CLOSED'
  | 'NOT_OPEN'
  | 'INVALID_STUDENT'
  | 'INVALID_CARD';

export interface ScanResult {
  code: ScanOutcomeCode;
  title: string;
  message: string;
  dateDisplay: string;
  attendanceStatus: 'PRESENT' | 'ABSENT' | 'PENDING' | 'INVALID';
  student?: {
    name: string;
    grNumber: string;
    contactNumber: string;
  };
}

export async function getSystemSettingsMap(): Promise<Record<string, string>> {
  try {
    const rows = await db.select().from(systemSettings);
    const map: Record<string, string> = {
      requireNfcToken: 'true',
      scheduleMode: 'STRICT_IST', // 'STRICT_IST' (8 AM - 3 PM) | 'EXTENDED_PREVIEW' (allows testing outside 8-3 IST)
      publicBaseUrl: '',
    };
    for (const row of rows) {
      map[row.key] = row.value;
    }
    return map;
  } catch (error) {
    console.error('Failed to load system settings:', error);
    return { requireNfcToken: 'true', scheduleMode: 'STRICT_IST', publicBaseUrl: '' };
  }
}

export async function setSystemSetting(key: string, value: string): Promise<void> {
  try {
    await db
      .insert(systemSettings)
      .values({ key, value, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: systemSettings.key,
        set: { value, updatedAt: new Date() },
      });
  } catch (error) {
    console.error('Failed to update system setting:', error);
    throw new Error('Failed to save system setting.', { cause: error });
  }
}

export async function getEffectiveWindowState(): Promise<{
  windowState: WindowState;
  scheduleMode: string;
  ist: ReturnType<typeof getKolkataNow>;
}> {
  const ist = getKolkataNow();
  const settings = await getSystemSettingsMap();
  const scheduleMode = settings['scheduleMode'] ?? 'STRICT_IST';

  if (scheduleMode === 'EXTENDED_PREVIEW') {
    return { windowState: 'OPEN', scheduleMode, ist };
  }
  return { windowState: ist.windowState, scheduleMode, ist };
}

/**
 * Reconciles automatic ABSENT entries for active students who did not scan before 3:00 PM IST.
 * Safe to run concurrently and idempotently due to unique index (student_id, attendance_date).
 */
export async function reconcileAbsentForDate(
  targetDateStr: string,
  forceEvenIfBeforeDeadline = false,
): Promise<{ markedAbsent: number; dateStr: string }> {
  try {
    const ist = getKolkataNow();
    if (!forceEvenIfBeforeDeadline) {
      if (targetDateStr > ist.dateStr) {
        return { markedAbsent: 0, dateStr: targetDateStr };
      }
      if (targetDateStr === ist.dateStr && ist.windowState !== 'CLOSED') {
        return { markedAbsent: 0, dateStr: targetDateStr };
      }
    }

    const activeStudents = await db
      .select({
        id: students.id,
        name: students.name,
        grNumber: students.grNumber,
        createdAt: students.createdAt,
      })
      .from(students)
      .where(eq(students.isActive, true));

    if (activeStudents.length === 0) {
      return { markedAbsent: 0, dateStr: targetDateStr };
    }

    const existing = await db
      .select({ studentId: dailyAttendance.studentId })
      .from(dailyAttendance)
      .where(eq(dailyAttendance.attendanceDate, targetDateStr));

    const recordedIds = new Set(existing.map((r) => r.studentId));
    const missingStudents = activeStudents.filter((s) => {
      if (recordedIds.has(s.id)) return false;
      const createdIstDate = formatIstDateFromTimestamp(s.createdAt);
      // Only auto-absent for dates on or after the student was registered
      return createdIstDate <= targetDateStr;
    });

    if (missingStudents.length === 0) {
      return { markedAbsent: 0, dateStr: targetDateStr };
    }

    const inserted = await db
      .insert(dailyAttendance)
      .values(
        missingStudents.map((s) => ({
          studentId: s.id,
          studentName: s.name,
          grNumber: s.grNumber,
          attendanceDate: targetDateStr,
          status: 'ABSENT',
          markedVia: 'AUTO_ABSENT',
        })),
      )
      .onConflictDoNothing({
        target: [dailyAttendance.studentId, dailyAttendance.attendanceDate],
      })
      .returning({ id: dailyAttendance.id });

    return { markedAbsent: inserted.length, dateStr: targetDateStr };
  } catch (error) {
    console.error('Failed to reconcile automatic absent records:', error);
    throw new Error('Failed to reconcile daily attendance.', { cause: error });
  }
}

export async function reconcileRecentDays(): Promise<void> {
  const ist = getKolkataNow();
  const recentDates = getPastKolkataDates(7, ist.dateStr);
  for (const dateStr of recentDates) {
    if (dateStr < ist.dateStr || ist.windowState === 'CLOSED') {
      await reconcileAbsentForDate(dateStr, false);
    }
  }
}

export function generateCardToken(): string {
  return crypto.randomBytes(24).toString('base64url');
}

export async function processNfcScan(params: {
  grNumber: string;
  token?: string;
}): Promise<{ httpStatus: number; result: ScanResult }> {
  try {
    const cleanGr = params.grNumber.trim();
    const ist = getKolkataNow();
    const settings = await getSystemSettingsMap();
    const requireNfcToken = settings['requireNfcToken'] !== 'false';
    const { windowState } = await getEffectiveWindowState();

    if (!cleanGr) {
      return {
        httpStatus: 404,
        result: {
          code: 'INVALID_STUDENT',
          title: 'INVALID STUDENT',
          message: 'Please contact the administrator.',
          dateDisplay: ist.displayDate,
          attendanceStatus: 'INVALID',
        },
      };
    }

    const [student] = await db
      .select()
      .from(students)
      .where(eq(students.grNumber, cleanGr))
      .limit(1);

    if (!student || !student.isActive) {
      return {
        httpStatus: 404,
        result: {
          code: 'INVALID_STUDENT',
          title: 'INVALID STUDENT',
          message: 'Please contact the administrator.',
          dateDisplay: ist.displayDate,
          attendanceStatus: 'INVALID',
        },
      };
    }

    const studentInfo = {
      name: student.name,
      grNumber: student.grNumber,
      contactNumber: student.contactNumber,
    };

    if (requireNfcToken) {
      const providedToken = params.token?.trim() || '';
      if (!providedToken) {
        return {
          httpStatus: 403,
          result: {
            code: 'INVALID_CARD',
            title: 'NFC CARD REQUIRED',
            message:
              'Physical NFC card verification token is missing. Scan your assigned NFC card or contact the administrator.',
            dateDisplay: ist.displayDate,
            attendanceStatus: 'INVALID',
            student: studentInfo,
          },
        };
      }

      const [matchedCard] = await db
        .select()
        .from(nfcCards)
        .where(
          and(
            eq(nfcCards.studentId, student.id),
            eq(nfcCards.cardToken, providedToken),
            eq(nfcCards.isActive, true),
          ),
        )
        .limit(1);

      if (!matchedCard) {
        return {
          httpStatus: 403,
          result: {
            code: 'INVALID_CARD',
            title: 'INVALID NFC CARD',
            message:
              'This NFC card has been deactivated or replaced. Please contact the administrator.',
            dateDisplay: ist.displayDate,
            attendanceStatus: 'INVALID',
            student: studentInfo,
          },
        };
      }
    }

    // Check attendance record for today first if already marked PRESENT
    const [existingToday] = await db
      .select()
      .from(dailyAttendance)
      .where(
        and(
          eq(dailyAttendance.studentId, student.id),
          eq(dailyAttendance.attendanceDate, ist.dateStr),
        ),
      )
      .limit(1);

    if (existingToday?.status === 'PRESENT') {
      return {
        httpStatus: 200,
        result: {
          code: 'ALREADY_PRESENT',
          title: 'ALREADY PRESENT',
          message: 'Your attendance has already been recorded today.',
          dateDisplay: ist.displayDate,
          attendanceStatus: 'PRESENT',
          student: studentInfo,
        },
      };
    }

    if (windowState === 'BEFORE_OPEN') {
      return {
        httpStatus: 403,
        result: {
          code: 'NOT_OPEN',
          title: 'ATTENDANCE NOT OPEN',
          message: 'Daily attendance opens at 8:00 AM.',
          dateDisplay: ist.displayDate,
          attendanceStatus: 'PENDING',
          student: studentInfo,
        },
      };
    }

    if (windowState === 'CLOSED') {
      await reconcileAbsentForDate(ist.dateStr, false);
      return {
        httpStatus: 403,
        result: {
          code: 'CLOSED',
          title: 'ATTENDANCE CLOSED',
          message: "Today's attendance submission deadline has passed.",
          dateDisplay: ist.displayDate,
          attendanceStatus: 'ABSENT',
          student: studentInfo,
        },
      };
    }

    // Window is OPEN (08:00 AM - 03:00 PM IST): insert atomically
    const inserted = await db
      .insert(dailyAttendance)
      .values({
        studentId: student.id,
        studentName: student.name,
        grNumber: student.grNumber,
        attendanceDate: ist.dateStr,
        status: 'PRESENT',
        markedVia: 'NFC',
      })
      .onConflictDoNothing({
        target: [dailyAttendance.studentId, dailyAttendance.attendanceDate],
      })
      .returning();

    if (inserted.length === 0) {
      // Another request beat us or an existing record existed
      const [recheck] = await db
        .select()
        .from(dailyAttendance)
        .where(
          and(
            eq(dailyAttendance.studentId, student.id),
            eq(dailyAttendance.attendanceDate, ist.dateStr),
          ),
        )
        .limit(1);

      if (recheck?.status === 'ABSENT') {
        return {
          httpStatus: 403,
          result: {
            code: 'CLOSED',
            title: 'ATTENDANCE CLOSED',
            message: "Today's attendance submission deadline has passed.",
            dateDisplay: ist.displayDate,
            attendanceStatus: 'ABSENT',
            student: studentInfo,
          },
        };
      }

      return {
        httpStatus: 200,
        result: {
          code: 'ALREADY_PRESENT',
          title: 'ALREADY PRESENT',
          message: 'Your attendance has already been recorded today.',
          dateDisplay: ist.displayDate,
          attendanceStatus: 'PRESENT',
          student: studentInfo,
        },
      };
    }

    return {
      httpStatus: 200,
      result: {
        code: 'PRESENT',
        title: 'PRESENT',
        message: 'Attendance successfully marked!',
        dateDisplay: ist.displayDate,
        attendanceStatus: 'PRESENT',
        student: studentInfo,
      },
    };
  } catch (error) {
    console.error('Error processing NFC attendance scan:', error);
    throw new Error('Failed to verify attendance scan.', { cause: error });
  }
}

export async function getDashboardSummary(targetDateStr?: string) {
  try {
    const ist = getKolkataNow();
    const dateStr = targetDateStr || ist.dateStr;
    const { windowState, scheduleMode } = await getEffectiveWindowState();

    if (dateStr < ist.dateStr || (dateStr === ist.dateStr && ist.windowState === 'CLOSED')) {
      await reconcileAbsentForDate(dateStr, false);
    }

    const allStudents = await db
      .select()
      .from(students)
      .orderBy(asc(students.grNumber));

    const cards = await db
      .select()
      .from(nfcCards)
      .orderBy(desc(nfcCards.assignedAt));

    const records = await db
      .select()
      .from(dailyAttendance)
      .where(eq(dailyAttendance.attendanceDate, dateStr));

    const recordMap = new Map(records.map((r) => [r.studentId, r]));
    const activeCardMap = new Map<number, (typeof cards)[number]>();
    for (const c of cards) {
      if (c.isActive && !activeCardMap.has(c.studentId)) {
        activeCardMap.set(c.studentId, c);
      }
    }

    const activeStudents = allStudents.filter((s) => s.isActive);

    const roster = allStudents.map((s) => {
      const rec = recordMap.get(s.id);
      const activeCard = activeCardMap.get(s.id);
      let status: 'PRESENT' | 'ABSENT' | 'PENDING' = 'PENDING';
      if (rec) {
        status = rec.status === 'PRESENT' ? 'PRESENT' : 'ABSENT';
      } else if (dateStr < ist.dateStr || (dateStr === ist.dateStr && ist.windowState === 'CLOSED')) {
        status = 'ABSENT';
      }
      return {
        id: s.id,
        name: s.name,
        grNumber: s.grNumber,
        contactNumber: s.contactNumber,
        isActive: s.isActive,
        createdAt: s.createdAt,
        attendanceStatus: status,
        markedVia: rec?.markedVia ?? null,
        markedAt: rec?.markedAt ?? null,
        hasActiveCard: Boolean(activeCard),
        cardToken: activeCard?.cardToken ?? null,
        cardChipType: activeCard?.chipType ?? null,
        cardUid: activeCard?.cardUid ?? null,
      };
    });

    const activeRoster = roster.filter((r) => r.isActive);
    const presentCount = activeRoster.filter((r) => r.attendanceStatus === 'PRESENT').length;
    const absentCount = activeRoster.filter((r) => r.attendanceStatus === 'ABSENT').length;
    const pendingCount = activeRoster.filter((r) => r.attendanceStatus === 'PENDING').length;
    const totalActive = activeStudents.length;
    const attendancePercentage =
      totalActive > 0 ? Math.round((presentCount / totalActive) * 1000) / 10 : 0;

    return {
      dateStr,
      displayDate: formatDisplayDate(dateStr),
      istTime24: ist.time24,
      windowState,
      realWindowState: ist.windowState,
      scheduleMode,
      stats: {
        totalStudents: totalActive,
        totalRegisteredIncludingInactive: allStudents.length,
        presentToday: presentCount,
        absentToday: absentCount,
        pendingToday: pendingCount,
        attendancePercentage,
      },
      roster,
    };
  } catch (error) {
    console.error('Failed to build dashboard summary:', error);
    throw new Error('Failed to load attendance dashboard.', { cause: error });
  }
}

export async function getStudentAttendanceHistory(studentId: number) {
  try {
    const [student] = await db
      .select()
      .from(students)
      .where(eq(students.id, studentId))
      .limit(1);

    if (!student) return null;

    const records = await db
      .select()
      .from(dailyAttendance)
      .where(eq(dailyAttendance.studentId, studentId))
      .orderBy(desc(dailyAttendance.attendanceDate));

    const cards = await db
      .select()
      .from(nfcCards)
      .where(eq(nfcCards.studentId, studentId))
      .orderBy(desc(nfcCards.assignedAt));

    const presentDays = records.filter((r) => r.status === 'PRESENT').length;
    const absentDays = records.filter((r) => r.status === 'ABSENT').length;
    const totalDays = presentDays + absentDays;
    const rate = totalDays > 0 ? Math.round((presentDays / totalDays) * 1000) / 10 : 0;

    return {
      student,
      cards,
      records,
      summary: {
        presentDays,
        absentDays,
        totalDays,
        rate,
      },
    };
  } catch (error) {
    console.error('Failed to fetch student attendance history:', error);
    throw new Error('Failed to fetch student history.', { cause: error });
  }
}

export async function getAttendanceReportData(params: {
  type: 'daily' | 'weekly' | 'monthly';
  dateStr?: string;
  monthStr?: string;
}) {
  try {
    const ist = getKolkataNow();
    let dates: string[] = [];

    if (params.type === 'daily') {
      const target = params.dateStr || ist.dateStr;
      if (target < ist.dateStr || (target === ist.dateStr && ist.windowState === 'CLOSED')) {
        await reconcileAbsentForDate(target, false);
      }
      dates = [target];
    } else if (params.type === 'weekly') {
      dates = getPastKolkataDates(7, params.dateStr || ist.dateStr);
      for (const d of dates) {
        if (d < ist.dateStr || (d === ist.dateStr && ist.windowState === 'CLOSED')) {
          await reconcileAbsentForDate(d, false);
        }
      }
    } else {
      const ym = params.monthStr || ist.dateStr.slice(0, 7);
      const [y, m] = ym.split('-').map(Number);
      const daysInMonth = y && m ? new Date(Date.UTC(y, m, 0)).getUTCDate() : 30;
      for (let day = 1; day <= daysInMonth; day++) {
        const dStr = `${ym}-${String(day).padStart(2, '0')}`;
        if (dStr <= ist.dateStr) {
          dates.push(dStr);
          if (dStr < ist.dateStr || ist.windowState === 'CLOSED') {
            await reconcileAbsentForDate(dStr, false);
          }
        }
      }
    }

    const allStudents = await db.select().from(students).orderBy(asc(students.grNumber));
    const records =
      dates.length > 0
        ? await db
            .select()
            .from(dailyAttendance)
            .where(inArray(dailyAttendance.attendanceDate, dates))
        : [];

    const byStudentDate = new Map<string, string>();
    for (const r of records) {
      byStudentDate.set(`${r.studentId}:${r.attendanceDate}`, r.status);
    }

    const rows = allStudents.map((s) => {
      let present = 0;
      let absent = 0;
      const dailyBreakdown: Record<string, string> = {};
      for (const d of dates) {
        const st = byStudentDate.get(`${s.id}:${d}`);
        if (st === 'PRESENT') {
          present++;
          dailyBreakdown[d] = 'PRESENT';
        } else if (st === 'ABSENT') {
          absent++;
          dailyBreakdown[d] = 'ABSENT';
        } else {
          dailyBreakdown[d] = 'PENDING';
        }
      }
      const total = present + absent;
      const percentage = total > 0 ? Math.round((present / total) * 1000) / 10 : 0;
      return {
        studentId: s.id,
        name: s.name,
        grNumber: s.grNumber,
        contactNumber: s.contactNumber,
        isActive: s.isActive,
        presentDays: present,
        absentDays: absent,
        totalRecordedDays: total,
        attendancePercentage: percentage,
        dailyBreakdown,
      };
    });

    return {
      type: params.type,
      dates,
      rows,
    };
  } catch (error) {
    console.error('Failed to generate attendance report:', error);
    throw new Error('Failed to generate attendance report.', { cause: error });
  }
}
