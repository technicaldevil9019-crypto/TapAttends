import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import ExcelJS from 'exceljs';
import { createServer as createViteServer } from 'vite';
import { and, desc, eq, ne } from 'drizzle-orm';
import { db } from './src/db/index.ts';
import { dailyAttendance, nfcCards, students } from './src/db/schema.ts';
import {
  authenticateAdmin,
  getAuthBootstrapStatus,
  requireAdmin,
  setupFirstAdmin,
  signAdminToken,
  type AdminRequest,
} from './src/server/auth.ts';
import {
  generateCardToken,
  getAttendanceReportData,
  getDashboardSummary,
  getStudentAttendanceHistory,
  getSystemSettingsMap,
  processNfcScan,
  reconcileAbsentForDate,
  reconcileRecentDays,
  setSystemSetting,
} from './src/server/attendanceService.ts';
import { generateAttendanceInsight } from './src/server/geminiInsights.ts';
import { getKolkataNow } from './src/server/time.ts';

const PORT = 3000;
const GR_REGEX = /^[A-Za-z0-9_-]{1,32}$/;
const PHONE_REGEX = /^[0-9+\-\s()]{7,18}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function sanitizeCsvCell(value: string | number): string {
  const raw = String(value ?? '');
  const safe = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

function validateStudentInput(body: unknown): {
  valid: boolean;
  error?: string;
  data?: { name: string; grNumber: string; contactNumber: string };
} {
  if (!body || typeof body !== 'object') {
    return { valid: false, error: 'Invalid request payload.' };
  }
  const { name, grNumber, contactNumber } = body as Record<string, unknown>;
  const cleanName = typeof name === 'string' ? name.trim() : '';
  const cleanGr = typeof grNumber === 'string' ? grNumber.trim() : '';
  const cleanContact = typeof contactNumber === 'string' ? contactNumber.trim() : '';

  if (!cleanName || cleanName.length < 2 || cleanName.length > 100) {
    return { valid: false, error: 'Student Name is required (2–100 characters).' };
  }
  if (!cleanGr || !GR_REGEX.test(cleanGr)) {
    return {
      valid: false,
      error: 'GR Number is required (1–32 alphanumeric, hyphen, or underscore characters).',
    };
  }
  const digitsOnly = cleanContact.replace(/\D/g, '');
  if (!cleanContact || !PHONE_REGEX.test(cleanContact) || digitsOnly.length < 10 || digitsOnly.length > 15) {
    return {
      valid: false,
      error: 'Contact Number must be a valid phone number (10–15 digits).',
    };
  }

  return {
    valid: true,
    data: { name: cleanName, grNumber: cleanGr, contactNumber: cleanContact },
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '1mb' }));

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timezone: 'Asia/Kolkata' });
  });

  // --------------------------------------------------------------------------
  // Authentication Routes
  // --------------------------------------------------------------------------
  app.get('/api/auth/status', async (_req, res) => {
    try {
      const status = await getAuthBootstrapStatus();
      res.json(status);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Unable to check auth status.',
      });
    }
  });

  app.post('/api/auth/setup', async (req, res) => {
    try {
      const { name, email, password } = (req.body ?? {}) as Record<string, unknown>;
      const cleanName = typeof name === 'string' ? name.trim() : '';
      const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
      const rawPassword = typeof password === 'string' ? password : '';

      if (!cleanName || cleanName.length < 2) {
        res.status(400).json({ error: 'Administrator name is required (at least 2 characters).' });
        return;
      }
      if (!EMAIL_REGEX.test(cleanEmail)) {
        res.status(400).json({ error: 'A valid email address is required.' });
        return;
      }
      if (rawPassword.length < 8) {
        res.status(400).json({ error: 'Password must be at least 8 characters long.' });
        return;
      }

      const admin = await setupFirstAdmin({
        name: cleanName,
        email: cleanEmail,
        password: rawPassword,
      });
      const token = signAdminToken(admin);
      res.status(201).json({ token, admin });
    } catch (error) {
      if (error instanceof Error && error.message === 'SETUP_LOCKED') {
        res.status(403).json({ error: 'Administrator setup is already locked.' });
        return;
      }
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to complete admin setup.',
      });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    try {
      const { email, password } = (req.body ?? {}) as Record<string, unknown>;
      const cleanEmail = typeof email === 'string' ? email.trim() : '';
      const rawPassword = typeof password === 'string' ? password : '';

      if (!rawPassword) {
        res.status(400).json({ error: 'Password or access code is required.' });
        return;
      }

      const admin = await authenticateAdmin(cleanEmail, rawPassword);
      if (!admin) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      const token = signAdminToken(admin);
      res.json({ token, admin });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Sign-in failed.',
      });
    }
  });

  app.get('/api/auth/me', requireAdmin, (req: AdminRequest, res) => {
    res.json({ admin: req.admin });
  });

  // --------------------------------------------------------------------------
  // Public Student NFC Scan Route (Automatic on Page Open — Zero Button Press)
  // --------------------------------------------------------------------------
  app.post('/api/attendance/scan', async (req, res) => {
    try {
      const { grNumber, token } = (req.body ?? {}) as Record<string, unknown>;
      const cleanGr = typeof grNumber === 'string' ? grNumber : '';
      const cleanToken = typeof token === 'string' ? token : undefined;

      const { httpStatus, result } = await processNfcScan({
        grNumber: cleanGr,
        token: cleanToken,
      });

      res.status(httpStatus).json(result);
    } catch (error) {
      res.status(500).json({
        code: 'INVALID_STUDENT',
        title: 'SYSTEM ERROR',
        message: error instanceof Error ? error.message : 'Unable to process NFC scan.',
        dateDisplay: getKolkataNow().displayDate,
        attendanceStatus: 'INVALID',
      });
    }
  });

  // --------------------------------------------------------------------------
  // Protected Administrator Routes
  // --------------------------------------------------------------------------
  app.get('/api/dashboard', requireAdmin, async (req, res) => {
    try {
      const dateParam = typeof req.query['date'] === 'string' ? req.query['date'] : undefined;
      if (dateParam && !/^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
        res.status(400).json({ error: 'Invalid date format. Use YYYY-MM-DD.' });
        return;
      }
      const data = await getDashboardSummary(dateParam);
      res.json(data);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to load dashboard.',
      });
    }
  });

  // Students CRUD
  app.get('/api/students', requireAdmin, async (_req, res) => {
    try {
      const allStudents = await db.select().from(students).orderBy(desc(students.createdAt));
      const allCards = await db.select().from(nfcCards).orderBy(desc(nfcCards.assignedAt));
      const cardByStudent = new Map<number, (typeof allCards)[number]>();
      for (const c of allCards) {
        if (c.isActive && !cardByStudent.has(c.studentId)) {
          cardByStudent.set(c.studentId, c);
        }
      }

      const items = allStudents.map((s) => {
        const activeCard = cardByStudent.get(s.id) ?? null;
        return {
          ...s,
          activeCard: activeCard
            ? {
                id: activeCard.id,
                chipType: activeCard.chipType,
                cardUid: activeCard.cardUid,
                cardToken: activeCard.cardToken,
                assignedAt: activeCard.assignedAt,
              }
            : null,
        };
      });

      res.json({ students: items });
    } catch (error) {
      console.error('Failed to fetch students:', error);
      res.status(500).json({ error: 'Failed to load students.' });
    }
  });

  app.post('/api/students', requireAdmin, async (req, res) => {
    try {
      const check = validateStudentInput(req.body);
      if (!check.valid || !check.data) {
        res.status(400).json({ error: check.error });
        return;
      }

      const { name, grNumber, contactNumber } = check.data;

      const [existing] = await db
        .select({ id: students.id })
        .from(students)
        .where(eq(students.grNumber, grNumber))
        .limit(1);

      if (existing) {
        res.status(409).json({
          error: `GR Number "${grNumber}" is already registered. Duplicate GR Numbers are not allowed.`,
        });
        return;
      }

      const [created] = await db
        .insert(students)
        .values({ name, grNumber, contactNumber, isActive: true })
        .returning();

      res.status(201).json({
        student: created,
        personalUrlPath: `/attendance/${encodeURIComponent(created.grNumber)}`,
      });
    } catch (error) {
      console.error('Failed to register student:', error);
      res.status(500).json({ error: 'Failed to register student.' });
    }
  });

  app.patch('/api/students/:id', requireAdmin, async (req, res) => {
    try {
      const id = Number(req.params['id']);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid student ID.' });
        return;
      }

      const [existing] = await db.select().from(students).where(eq(students.id, id)).limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Student not found.' });
        return;
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const nextIsActive =
        typeof body['isActive'] === 'boolean' ? body['isActive'] : existing.isActive;

      const hasProfileFields =
        body['name'] !== undefined ||
        body['grNumber'] !== undefined ||
        body['contactNumber'] !== undefined;

      let nextName = existing.name;
      let nextGr = existing.grNumber;
      let nextContact = existing.contactNumber;

      if (hasProfileFields) {
        const check = validateStudentInput({
          name: body['name'] ?? existing.name,
          grNumber: body['grNumber'] ?? existing.grNumber,
          contactNumber: body['contactNumber'] ?? existing.contactNumber,
        });
        if (!check.valid || !check.data) {
          res.status(400).json({ error: check.error });
          return;
        }
        nextName = check.data.name;
        nextGr = check.data.grNumber;
        nextContact = check.data.contactNumber;

        if (nextGr !== existing.grNumber) {
          const [dup] = await db
            .select({ id: students.id })
            .from(students)
            .where(and(eq(students.grNumber, nextGr), ne(students.id, id)))
            .limit(1);
          if (dup) {
            res.status(409).json({
              error: `GR Number "${nextGr}" is already assigned to another student.`,
            });
            return;
          }
        }
      }

      const [updated] = await db
        .update(students)
        .set({
          name: nextName,
          grNumber: nextGr,
          contactNumber: nextContact,
          isActive: nextIsActive,
          updatedAt: new Date(),
        })
        .where(eq(students.id, id))
        .returning();

      if (nextName !== existing.name || nextGr !== existing.grNumber) {
        await db
          .update(dailyAttendance)
          .set({ studentName: nextName, grNumber: nextGr })
          .where(eq(dailyAttendance.studentId, id));
      }

      res.json({ student: updated });
    } catch (error) {
      console.error('Failed to update student:', error);
      res.status(500).json({ error: 'Failed to update student record.' });
    }
  });

  app.delete('/api/students/:id', requireAdmin, async (req, res) => {
    try {
      const id = Number(req.params['id']);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid student ID.' });
        return;
      }

      const [deleted] = await db
        .delete(students)
        .where(eq(students.id, id))
        .returning({ id: students.id, name: students.name, grNumber: students.grNumber });

      if (!deleted) {
        res.status(404).json({ error: 'Student not found.' });
        return;
      }

      res.json({ deleted });
    } catch (error) {
      console.error('Failed to delete student:', error);
      res.status(500).json({ error: 'Failed to delete student record.' });
    }
  });

  app.get('/api/students/:id/history', requireAdmin, async (req, res) => {
    try {
      const id = Number(req.params['id']);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid student ID.' });
        return;
      }
      const history = await getStudentAttendanceHistory(id);
      if (!history) {
        res.status(404).json({ error: 'Student not found.' });
        return;
      }
      res.json(history);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to load student history.',
      });
    }
  });

  // --------------------------------------------------------------------------
  // NFC Card Management Routes
  // --------------------------------------------------------------------------
  app.get('/api/cards', requireAdmin, async (_req, res) => {
    try {
      const rows = await db
        .select({
          id: nfcCards.id,
          studentId: nfcCards.studentId,
          cardUid: nfcCards.cardUid,
          chipType: nfcCards.chipType,
          cardToken: nfcCards.cardToken,
          isActive: nfcCards.isActive,
          assignedAt: nfcCards.assignedAt,
          revokedAt: nfcCards.revokedAt,
          studentName: students.name,
          grNumber: students.grNumber,
          studentActive: students.isActive,
        })
        .from(nfcCards)
        .innerJoin(students, eq(nfcCards.studentId, students.id))
        .orderBy(desc(nfcCards.assignedAt));

      res.json({ cards: rows });
    } catch (error) {
      console.error('Failed to load NFC cards:', error);
      res.status(500).json({ error: 'Failed to load NFC cards.' });
    }
  });

  app.post('/api/cards/assign', requireAdmin, async (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const studentId = Number(body['studentId']);
      const chipTypeRaw = typeof body['chipType'] === 'string' ? body['chipType'].trim() : 'NTAG215';
      const chipType = ['NTAG213', 'NTAG215', 'NTAG216'].includes(chipTypeRaw)
        ? chipTypeRaw
        : 'NTAG215';
      const cardUidRaw = typeof body['cardUid'] === 'string' ? body['cardUid'].trim() : '';
      const cardUid = cardUidRaw ? cardUidRaw.toUpperCase() : null;
      const replaceExisting = body['replaceExisting'] === true;

      if (!Number.isInteger(studentId) || studentId <= 0) {
        res.status(400).json({ error: 'Valid studentId is required.' });
        return;
      }

      const [student] = await db
        .select()
        .from(students)
        .where(eq(students.id, studentId))
        .limit(1);

      if (!student) {
        res.status(404).json({ error: 'Student not found.' });
        return;
      }

      if (cardUid) {
        const [dupUid] = await db
          .select({ id: nfcCards.id })
          .from(nfcCards)
          .where(eq(nfcCards.cardUid, cardUid))
          .limit(1);
        if (dupUid) {
          res.status(409).json({
            error: `NFC Card UID "${cardUid}" is already registered to a card. Duplicate card assignments are prevented.`,
          });
          return;
        }
      }

      const existingActive = await db
        .select()
        .from(nfcCards)
        .where(and(eq(nfcCards.studentId, studentId), eq(nfcCards.isActive, true)));

      if (existingActive.length > 0 && !replaceExisting) {
        res.status(409).json({
          error:
            'This student already has an active NFC card assigned. Use "Replace Card" to issue a new sticker and revoke the previous one.',
        });
        return;
      }

      if (existingActive.length > 0 && replaceExisting) {
        await db
          .update(nfcCards)
          .set({ isActive: false, revokedAt: new Date() })
          .where(and(eq(nfcCards.studentId, studentId), eq(nfcCards.isActive, true)));
      }

      const cardToken = generateCardToken();
      const [created] = await db
        .insert(nfcCards)
        .values({
          studentId,
          cardUid,
          chipType,
          cardToken,
          isActive: true,
        })
        .returning();

      res.status(201).json({
        card: created,
        nfcUrlPath: `/attendance/${encodeURIComponent(student.grNumber)}?t=${encodeURIComponent(created.cardToken)}`,
      });
    } catch (error) {
      console.error('Failed to assign NFC card:', error);
      res.status(500).json({ error: 'Failed to assign NFC card.' });
    }
  });

  app.post('/api/cards/:id/replace', requireAdmin, async (req, res) => {
    try {
      const cardId = Number(req.params['id']);
      if (!Number.isInteger(cardId) || cardId <= 0) {
        res.status(400).json({ error: 'Invalid card ID.' });
        return;
      }

      const [oldCard] = await db
        .select()
        .from(nfcCards)
        .where(eq(nfcCards.id, cardId))
        .limit(1);

      if (!oldCard) {
        res.status(404).json({ error: 'NFC card not found.' });
        return;
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const chipTypeRaw = typeof body['chipType'] === 'string' ? body['chipType'].trim() : oldCard.chipType;
      const chipType = ['NTAG213', 'NTAG215', 'NTAG216'].includes(chipTypeRaw)
        ? chipTypeRaw
        : oldCard.chipType;
      const cardUidRaw = typeof body['cardUid'] === 'string' ? body['cardUid'].trim() : '';
      const cardUid = cardUidRaw ? cardUidRaw.toUpperCase() : null;

      if (cardUid) {
        const [dupUid] = await db
          .select({ id: nfcCards.id })
          .from(nfcCards)
          .where(eq(nfcCards.cardUid, cardUid))
          .limit(1);
        if (dupUid) {
          res.status(409).json({
            error: `NFC Card UID "${cardUid}" is already assigned to another card.`,
          });
          return;
        }
      }

      // Revoke all active cards for this student
      await db
        .update(nfcCards)
        .set({ isActive: false, revokedAt: new Date() })
        .where(and(eq(nfcCards.studentId, oldCard.studentId), eq(nfcCards.isActive, true)));

      const [student] = await db
        .select()
        .from(students)
        .where(eq(students.id, oldCard.studentId))
        .limit(1);

      const [created] = await db
        .insert(nfcCards)
        .values({
          studentId: oldCard.studentId,
          cardUid,
          chipType,
          cardToken: generateCardToken(),
          isActive: true,
        })
        .returning();

      res.status(201).json({
        card: created,
        nfcUrlPath: student
          ? `/attendance/${encodeURIComponent(student.grNumber)}?t=${encodeURIComponent(created.cardToken)}`
          : null,
      });
    } catch (error) {
      console.error('Failed to replace NFC card:', error);
      res.status(500).json({ error: 'Failed to replace NFC card.' });
    }
  });

  app.patch('/api/cards/:id/status', requireAdmin, async (req, res) => {
    try {
      const cardId = Number(req.params['id']);
      if (!Number.isInteger(cardId) || cardId <= 0) {
        res.status(400).json({ error: 'Invalid card ID.' });
        return;
      }
      const { isActive } = (req.body ?? {}) as Record<string, unknown>;
      if (typeof isActive !== 'boolean') {
        res.status(400).json({ error: 'isActive boolean is required.' });
        return;
      }

      const [card] = await db.select().from(nfcCards).where(eq(nfcCards.id, cardId)).limit(1);
      if (!card) {
        res.status(404).json({ error: 'NFC card not found.' });
        return;
      }

      if (isActive) {
        // Ensure only one active card per student at a time
        await db
          .update(nfcCards)
          .set({ isActive: false, revokedAt: new Date() })
          .where(and(eq(nfcCards.studentId, card.studentId), eq(nfcCards.isActive, true)));
      }

      const [updated] = await db
        .update(nfcCards)
        .set({
          isActive,
          revokedAt: isActive ? null : new Date(),
        })
        .where(eq(nfcCards.id, cardId))
        .returning();

      res.json({ card: updated });
    } catch (error) {
      console.error('Failed to update NFC card status:', error);
      res.status(500).json({ error: 'Failed to update NFC card status.' });
    }
  });

  // --------------------------------------------------------------------------
  // Reports & Exports (CSV + Excel .xlsx)
  // --------------------------------------------------------------------------
  app.get('/api/reports', requireAdmin, async (req, res) => {
    try {
      const rawType = req.query['type'];
      const type =
        rawType === 'weekly' || rawType === 'monthly' || rawType === 'daily' ? rawType : 'daily';
      const dateStr = typeof req.query['date'] === 'string' ? req.query['date'] : undefined;
      const monthStr = typeof req.query['month'] === 'string' ? req.query['month'] : undefined;

      const report = await getAttendanceReportData({ type, dateStr, monthStr });
      res.json(report);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to load attendance report.',
      });
    }
  });

  app.get('/api/reports/export', requireAdmin, async (req, res) => {
    try {
      const rawFormat = req.query['format'];
      const format = rawFormat === 'xlsx' ? 'xlsx' : 'csv';
      const rawType = req.query['type'];
      const type =
        rawType === 'weekly' || rawType === 'monthly' || rawType === 'daily' ? rawType : 'daily';
      const dateStr = typeof req.query['date'] === 'string' ? req.query['date'] : undefined;
      const monthStr = typeof req.query['month'] === 'string' ? req.query['month'] : undefined;

      const report = await getAttendanceReportData({ type, dateStr, monthStr });
      const filenameBase = `attendance-${type}-${dateStr || monthStr || getKolkataNow().dateStr}`;

      if (format === 'csv') {
        const headers = [
          'GR Number',
          'Student Name',
          'Contact Number',
          'Present Days',
          'Absent Days',
          'Attendance %',
          ...report.dates,
        ];
        const lines = [headers.map(sanitizeCsvCell).join(',')];
        for (const r of report.rows) {
          const rowCells = [
            r.grNumber,
            r.name,
            r.contactNumber,
            r.presentDays,
            r.absentDays,
            `${r.attendancePercentage}%`,
            ...report.dates.map((d) => r.dailyBreakdown[d] || 'PENDING'),
          ];
          lines.push(rowCells.map(sanitizeCsvCell).join(','));
        }
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${filenameBase}.csv"`);
        res.send(lines.join('\r\n'));
        return;
      }

      const workbook = new ExcelJS.Workbook();
      workbook.creator = 'CampusTap NFC Attendance';
      workbook.created = new Date();
      const sheet = workbook.addWorksheet(`${type.toUpperCase()} Report`);

      sheet.columns = [
        { header: 'GR Number', key: 'grNumber', width: 16 },
        { header: 'Student Name', key: 'name', width: 28 },
        { header: 'Contact Number', key: 'contactNumber', width: 18 },
        { header: 'Present Days', key: 'presentDays', width: 14 },
        { header: 'Absent Days', key: 'absentDays', width: 14 },
        { header: 'Attendance %', key: 'percentage', width: 15 },
        ...report.dates.map((d) => ({ header: d, key: `d_${d}`, width: 13 })),
      ];

      sheet.getRow(1).font = { bold: true };

      for (const r of report.rows) {
        const rowObj: Record<string, string | number> = {
          grNumber: r.grNumber,
          name: r.name,
          contactNumber: r.contactNumber,
          presentDays: r.presentDays,
          absentDays: r.absentDays,
          percentage: `${r.attendancePercentage}%`,
        };
        for (const d of report.dates) {
          rowObj[`d_${d}`] = r.dailyBreakdown[d] || 'PENDING';
        }
        sheet.addRow(rowObj);
      }

      const buffer = await workbook.xlsx.writeBuffer();
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      res.setHeader('Content-Disposition', `attachment; filename="${filenameBase}.xlsx"`);
      res.send(Buffer.from(buffer));
    } catch (error) {
      console.error('Failed to export report:', error);
      res.status(500).json({ error: 'Failed to export attendance report.' });
    }
  });

  // --------------------------------------------------------------------------
  // System Settings & Automatic Schedule Reconciliation
  // --------------------------------------------------------------------------
  app.get('/api/settings', requireAdmin, async (_req, res) => {
    try {
      const settings = await getSystemSettingsMap();
      const ist = getKolkataNow();
      res.json({
        requireNfcToken: settings['requireNfcToken'] !== 'false',
        scheduleMode: settings['scheduleMode'] || 'STRICT_IST',
        publicBaseUrl: settings['publicBaseUrl'] || '',
        ist,
      });
    } catch (error) {
      res.status(500).json({ error: 'Failed to load settings.' });
    }
  });

  app.patch('/api/settings', requireAdmin, async (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      if (typeof body['requireNfcToken'] === 'boolean') {
        await setSystemSetting('requireNfcToken', body['requireNfcToken'] ? 'true' : 'false');
      }
      if (body['scheduleMode'] === 'STRICT_IST' || body['scheduleMode'] === 'EXTENDED_PREVIEW') {
        await setSystemSetting('scheduleMode', body['scheduleMode']);
      }
      if (typeof body['publicBaseUrl'] === 'string') {
        const rawUrl = body['publicBaseUrl'].trim().replace(/\/+$/, '');
        if (!rawUrl) {
          await setSystemSetting('publicBaseUrl', '');
        } else {
          let parsed: URL;
          try {
            parsed = new URL(rawUrl);
          } catch {
            res.status(400).json({ error: 'Public NFC Base URL must be a valid https:// or http:// URL.' });
            return;
          }
          if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
            res.status(400).json({ error: 'Public NFC Base URL must start with https:// or http://.' });
            return;
          }
          await setSystemSetting('publicBaseUrl', parsed.origin);
        }
      }
      const settings = await getSystemSettingsMap();
      res.json({
        requireNfcToken: settings['requireNfcToken'] !== 'false',
        scheduleMode: settings['scheduleMode'] || 'STRICT_IST',
        publicBaseUrl: settings['publicBaseUrl'] || '',
        ist: getKolkataNow(),
      });
    } catch (error) {
      res.status(500).json({ error: 'Failed to update settings.' });
    }
  });

  app.post('/api/attendance/reconcile-absent', requireAdmin, async (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const targetDate =
        typeof body['dateStr'] === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body['dateStr'])
          ? body['dateStr']
          : getKolkataNow().dateStr;
      const force = body['force'] === true;

      const result = await reconcileAbsentForDate(targetDate, force);
      res.json(result);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to reconcile absent students.',
      });
    }
  });

  // --------------------------------------------------------------------------
  // Gemini Attendance Insights (Low-Latency Flash Lite + High-Thinking Mode)
  // --------------------------------------------------------------------------
  app.post('/api/insights', requireAdmin, async (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const question = typeof body['question'] === 'string' ? body['question'].trim() : '';
      const mode = body['mode'] === 'deep' ? 'deep' : 'fast';

      if (!question || question.length > 1000) {
        res.status(400).json({ error: 'Please provide a question (1–1000 characters).' });
        return;
      }

      const todaySummary = await getDashboardSummary();
      const weeklyReport = await getAttendanceReportData({ type: 'weekly' });

      const contextLines = [
        `Current Date (IST): ${todaySummary.displayDate} (${todaySummary.dateStr})`,
        `Today Active Students: ${todaySummary.stats.totalStudents}`,
        `Present Today: ${todaySummary.stats.presentToday}`,
        `Absent Today: ${todaySummary.stats.absentToday}`,
        `Pending Today: ${todaySummary.stats.pendingToday}`,
        `Today Attendance %: ${todaySummary.stats.attendancePercentage}%`,
        '',
        '7-Day Per-Student Breakdown:',
        ...weeklyReport.rows.map(
          (r) =>
            `- GR ${r.grNumber} | ${r.name} | Active: ${r.isActive} | Present: ${r.presentDays}d | Absent: ${r.absentDays}d | Rate: ${r.attendancePercentage}%`,
        ),
      ];

      const insight = await generateAttendanceInsight({
        question,
        mode,
        contextSummary: contextLines.join('\n'),
      });

      res.json(insight);
    } catch (error) {
      console.error('Gemini insights error:', error);
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to generate attendance insights.',
      });
    }
  });

  // Return JSON 404 for unknown API paths instead of falling through to SPA HTML
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // --------------------------------------------------------------------------
  // Frontend Serving (Vite Dev Middleware or Production Static Dist)
  // --------------------------------------------------------------------------
  const isProd = process.env['NODE_ENV'] === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NFC Smart Attendance Server listening on http://0.0.0.0:${PORT}`);

    // Background scheduler: reconciles missed 3:00 PM IST auto-absent records
    // Runs lazily after server boot and every 60s so absent marking works even with zero open browsers.
    setTimeout(() => {
      reconcileRecentDays().catch((err) =>
        console.error('Initial background absent reconciliation failed:', err),
      );
    }, 3000);

    setInterval(() => {
      const ist = getKolkataNow();
      if (ist.windowState === 'CLOSED') {
        reconcileAbsentForDate(ist.dateStr, false).catch((err) =>
          console.error('Scheduled 3:00 PM IST absent reconciliation failed:', err),
        );
      }
    }, 60_000);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
