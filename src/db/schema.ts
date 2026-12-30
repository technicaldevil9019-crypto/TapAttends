import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const students = pgTable('students', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  grNumber: text('gr_number').notNull().unique(),
  contactNumber: text('contact_number').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const nfcCards = pgTable('nfc_cards', {
  id: serial('id').primaryKey(),
  studentId: integer('student_id')
    .references(() => students.id, { onDelete: 'cascade' })
    .notNull(),
  cardUid: text('card_uid').unique(),
  chipType: text('chip_type').notNull().default('NTAG215'),
  cardToken: text('card_token').notNull().unique(),
  isActive: boolean('is_active').notNull().default(true),
  assignedAt: timestamp('assigned_at').defaultNow().notNull(),
  revokedAt: timestamp('revoked_at'),
});

export const dailyAttendance = pgTable(
  'daily_attendance',
  {
    id: serial('id').primaryKey(),
    studentId: integer('student_id')
      .references(() => students.id, { onDelete: 'cascade' })
      .notNull(),
    studentName: text('student_name').notNull(),
    grNumber: text('gr_number').notNull(),
    attendanceDate: text('attendance_date').notNull(), // YYYY-MM-DD in Asia/Kolkata
    status: text('status').notNull(), // 'PRESENT' | 'ABSENT'
    markedVia: text('marked_via').notNull().default('NFC'), // 'NFC' | 'AUTO_ABSENT' | 'ADMIN'
    markedAt: timestamp('marked_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('daily_attendance_student_date_idx').on(table.studentId, table.attendanceDate),
  ],
);

export const administrators = pgTable('administrators', {
  id: serial('id').primaryKey(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  passwordHash: text('password_hash').notNull(),
  role: text('role').notNull().default('ADMIN'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const systemSettings = pgTable('system_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const studentsRelations = relations(students, ({ many }) => ({
  nfcCards: many(nfcCards),
  attendanceRecords: many(dailyAttendance),
}));

export const nfcCardsRelations = relations(nfcCards, ({ one }) => ({
  student: one(students, {
    fields: [nfcCards.studentId],
    references: [students.id],
  }),
}));

export const dailyAttendanceRelations = relations(dailyAttendance, ({ one }) => ({
  student: one(students, {
    fields: [dailyAttendance.studentId],
    references: [students.id],
  }),
}));
