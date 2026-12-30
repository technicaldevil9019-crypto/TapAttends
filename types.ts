export interface AdminUser {
  id: number;
  email: string;
  name: string;
  role: string;
}

export interface AuthStatus {
  needsSetup: boolean;
  envPasscodeConfigured: boolean;
  adminCount: number;
}

export interface ActiveCardSummary {
  id: number;
  chipType: string;
  cardUid: string | null;
  cardToken: string;
  assignedAt: string;
}

export interface StudentRecord {
  id: number;
  name: string;
  grNumber: string;
  contactNumber: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  activeCard?: ActiveCardSummary | null;
}

export interface RosterItem {
  id: number;
  name: string;
  grNumber: string;
  contactNumber: string;
  isActive: boolean;
  createdAt: string;
  attendanceStatus: 'PRESENT' | 'ABSENT' | 'PENDING';
  markedVia: string | null;
  markedAt: string | null;
  hasActiveCard: boolean;
  cardToken: string | null;
  cardChipType: string | null;
  cardUid: string | null;
}

export interface DashboardData {
  dateStr: string;
  displayDate: string;
  istTime24: string;
  windowState: 'BEFORE_OPEN' | 'OPEN' | 'CLOSED';
  realWindowState: 'BEFORE_OPEN' | 'OPEN' | 'CLOSED';
  scheduleMode: 'STRICT_IST' | 'EXTENDED_PREVIEW';
  stats: {
    totalStudents: number;
    totalRegisteredIncludingInactive: number;
    presentToday: number;
    absentToday: number;
    pendingToday: number;
    attendancePercentage: number;
  };
  roster: RosterItem[];
}

export interface NfcCardRecord {
  id: number;
  studentId: number;
  cardUid: string | null;
  chipType: string;
  cardToken: string;
  isActive: boolean;
  assignedAt: string;
  revokedAt: string | null;
  studentName: string;
  grNumber: string;
  studentActive: boolean;
}

export interface StudentHistoryResponse {
  student: StudentRecord;
  cards: Array<{
    id: number;
    cardUid: string | null;
    chipType: string;
    cardToken: string;
    isActive: boolean;
    assignedAt: string;
    revokedAt: string | null;
  }>;
  records: Array<{
    id: number;
    attendanceDate: string;
    status: 'PRESENT' | 'ABSENT';
    markedVia: string;
    markedAt: string;
  }>;
  summary: {
    presentDays: number;
    absentDays: number;
    totalDays: number;
    rate: number;
  };
}

export interface ReportRow {
  studentId: number;
  name: string;
  grNumber: string;
  contactNumber: string;
  isActive: boolean;
  presentDays: number;
  absentDays: number;
  totalRecordedDays: number;
  attendancePercentage: number;
  dailyBreakdown: Record<string, string>;
}

export interface ReportResponse {
  type: 'daily' | 'weekly' | 'monthly';
  dates: string[];
  rows: ReportRow[];
}

export interface ScanOutcome {
  code:
    | 'PRESENT'
    | 'ALREADY_PRESENT'
    | 'CLOSED'
    | 'NOT_OPEN'
    | 'INVALID_STUDENT'
    | 'INVALID_CARD';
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

export interface SystemSettingsResponse {
  requireNfcToken: boolean;
  scheduleMode: 'STRICT_IST' | 'EXTENDED_PREVIEW';
  publicBaseUrl: string;
  ist: {
    dateStr: string;
    displayDate: string;
    time24: string;
    windowState: 'BEFORE_OPEN' | 'OPEN' | 'CLOSED';
  };
}
