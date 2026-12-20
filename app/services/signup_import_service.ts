import { readFile } from 'node:fs/promises'
import { errors as vineErrors } from '@vinejs/vine'
import type { Infer } from '@vinejs/vine/types'
import db from '@adonisjs/lucid/services/db'
import { parse as parseCsv } from 'csv-parse/sync'
import ExcelJS from 'exceljs'
import { DateTime } from 'luxon'
import Learner from '#models/learner'
import Signup from '#models/signup'
import { signupImportRowValidator } from '#validators/signup'
import { Gender } from '#values/gender'

type ImportRow = Infer<typeof signupImportRowValidator>

export type SignupImportResult =
  | { ok: false; errors: string[] }
  | { ok: true; signups: number; learners: number; skipped: number }

/** The upload template's columns, in order. */
export const SIGNUP_IMPORT_COLUMNS = [
  'parent_name',
  'parent_email',
  'parent_phone',
  'parent_whatsapp',
  'registrant_role',
  'message',
  'learner_first_name',
  'learner_last_name',
  'date_of_birth',
  'gender',
  'relation_to_learner',
  'nationality',
  'residential_location',
  'medical_info',
  'swimming_experience',
] as const

/** Stop listing problems after this many; the file needs fixing either way. */
const MAX_ERRORS = 50

type RawRow = { line: number; values: Record<string, unknown> }

function headerKey(value: unknown) {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/\*/g, '')
    .trim()
    .replace(/\s+/g, '_')
}

/** Spreadsheet dates arrive as UTC midnight; validated dates as local midnight. */
function isoDate(value: Date, zone: 'utc' | 'local' = 'local') {
  return DateTime.fromJSDate(value, { zone }).toISODate()!
}

/**
 * Tidies a raw cell before validation: trims text, treats blanks as missing,
 * and accepts the casing people actually type for the dropdown columns.
 */
function sanitise(column: string, value: unknown): unknown {
  if (value instanceof Date) {
    return isoDate(value, 'utc')
  }
  if (value === null || value === undefined) {
    return undefined
  }
  const text = String(value).trim()
  if (text === '') {
    return undefined
  }
  switch (column) {
    case 'gender':
      return (
        [Gender.MALE, Gender.FEMALE].find(
          (gender) => gender.toLowerCase() === text.toLowerCase()
        ) ?? text
      )
    case 'registrant_role':
    case 'relation_to_learner':
      return text.toLowerCase().replace(/[\s-]+/g, '_')
    case 'date_of_birth':
      return text.replace(/\//g, '-')
    default:
      return text
  }
}

/**
 * Bulk-adds sign-ups from the upload template (CSV or .xlsx). Every row is
 * checked first; one bad row stops the whole upload, so a corrected file can
 * simply be uploaded again. Rows sharing a parent email become one sign-up.
 * Learners the school already has (same name and date of birth under the same
 * parent email) are skipped, so re-uploading a file adds nothing twice.
 * Unlike the public form, an upload sends no notification emails.
 */
export default class SignupImportService {
  async import(schoolId: number, filePath: string, extname: string): Promise<SignupImportResult> {
    let raw: RawRow[]
    try {
      raw = extname === 'xlsx' ? await this.readXlsx(filePath) : await this.readCsv(filePath)
    } catch (error) {
      if (error instanceof ImportFileError) {
        return { ok: false, errors: [error.message] }
      }
      throw error
    }

    if (raw.length === 0) {
      return { ok: false, errors: ['The file has no learner rows.'] }
    }

    const { rows, errors } = await this.validate(raw)
    if (errors.length > 0) {
      return { ok: false, errors }
    }

    return this.persist(schoolId, rows)
  }

  protected async readCsv(filePath: string): Promise<RawRow[]> {
    let records: string[][]
    try {
      records = parseCsv(await readFile(filePath), {
        bom: true,
        relax_column_count: true,
        skip_empty_lines: false,
      })
    } catch {
      throw new ImportFileError(
        'The CSV file could not be read. Save it as CSV (UTF-8) and try again.'
      )
    }
    return this.rowsFrom(records)
  }

  protected async readXlsx(filePath: string): Promise<RawRow[]> {
    const workbook = new ExcelJS.Workbook()
    try {
      await workbook.xlsx.readFile(filePath)
    } catch {
      throw new ImportFileError('The Excel file could not be read. Save it as .xlsx and try again.')
    }
    const sheet = workbook.getWorksheet('Signups') ?? workbook.worksheets[0]
    if (!sheet) {
      throw new ImportFileError('The Excel file has no sheets.')
    }

    const records: unknown[][] = []
    sheet.eachRow({ includeEmpty: true }, (row, rowNumber) => {
      const values: unknown[] = []
      row.eachCell({ includeEmpty: true }, (cell, columnNumber) => {
        values[columnNumber - 1] = cell.value instanceof Date ? cell.value : cell.text
      })
      records[rowNumber - 1] = values
    })
    return this.rowsFrom(Array.from(records, (record) => record ?? []))
  }

  /** Maps records to rows by the header row, keeping spreadsheet line numbers. */
  protected rowsFrom(records: unknown[][]): RawRow[] {
    const header = (records[0] ?? []).map(headerKey)
    const missing = SIGNUP_IMPORT_COLUMNS.filter((column) => !header.includes(column))
    if (missing.length > 0) {
      throw new ImportFileError(
        `The file is missing these columns: ${missing.join(', ')}. Start from the upload template.`
      )
    }

    const rows: RawRow[] = []
    records.slice(1).forEach((record, index) => {
      const values: Record<string, unknown> = {}
      header.forEach((column, columnIndex) => {
        if ((SIGNUP_IMPORT_COLUMNS as readonly string[]).includes(column)) {
          values[column] = sanitise(column, record[columnIndex])
        }
      })
      if (Object.values(values).some((value) => value !== undefined)) {
        rows.push({ line: index + 2, values })
      }
    })
    return rows
  }

  protected async validate(raw: RawRow[]) {
    const rows: { line: number; row: ImportRow }[] = []
    const errors: string[] = []

    for (const { line, values } of raw) {
      try {
        rows.push({ line, row: await signupImportRowValidator.validate(values) })
      } catch (error) {
        if (!(error instanceof vineErrors.E_VALIDATION_ERROR)) {
          throw error
        }
        for (const message of error.messages as { field: string; message: string }[]) {
          errors.push(`Row ${line}, ${message.field}: ${message.message}`)
        }
      }
      if (errors.length >= MAX_ERRORS) {
        errors.splice(MAX_ERRORS)
        errors.push('…and possibly more. Fix these and upload again.')
        break
      }
    }

    return { rows, errors }
  }

  protected async persist(
    schoolId: number,
    rows: { line: number; row: ImportRow }[]
  ): Promise<SignupImportResult> {
    const byEmail = new Map<string, ImportRow[]>()
    for (const { row } of rows) {
      const email = row.parent_email.toLowerCase()
      byEmail.set(email, [...(byEmail.get(email) ?? []), row])
    }

    return db.transaction(async (trx) => {
      const result = { ok: true as const, signups: 0, learners: 0, skipped: 0 }

      for (const [email, group] of byEmail) {
        const existing = await Learner.query({ client: trx })
          .whereHas('signup', (signupQuery) =>
            signupQuery.where('schoolId', schoolId).whereRaw('lower(contact_email) = ?', [email])
          )
          .select('firstName', 'lastName', 'dateOfBirth')
        const known = new Set(
          existing.map((learner) =>
            this.learnerKey(learner.firstName, learner.lastName, learner.dateOfBirth.toISODate()!)
          )
        )

        const fresh = group.filter((row) => {
          const key = this.learnerKey(
            row.learner_first_name,
            row.learner_last_name,
            row.date_of_birth.toISODate()!
          )
          if (known.has(key)) {
            result.skipped += 1
            return false
          }
          known.add(key)
          return true
        })
        if (fresh.length === 0) {
          continue
        }

        const parent = fresh[0]
        const signup = await Signup.create(
          {
            schoolId,
            contactName: parent.parent_name,
            contactEmail: parent.parent_email,
            contactPhone: parent.parent_phone,
            whatsapp: parent.parent_whatsapp,
            registrantRole: parent.registrant_role ?? null,
            message: parent.message ?? null,
          },
          { client: trx }
        )
        await signup.related('learners').createMany(
          fresh.map((row) => ({
            firstName: row.learner_first_name,
            lastName: row.learner_last_name,
            dateOfBirth: row.date_of_birth,
            gender: row.gender,
            relation: row.relation_to_learner ?? null,
            nationality: row.nationality,
            residentialLocation: row.residential_location,
            medicalInfo: row.medical_info,
            swimmingExperience: row.swimming_experience ?? null,
          }))
        )
        result.signups += 1
        result.learners += fresh.length
      }

      return result
    })
  }

  protected learnerKey(firstName: string, lastName: string, dateOfBirth: string) {
    return [firstName, lastName, dateOfBirth].map((part) => part.trim().toLowerCase()).join('|')
  }
}

class ImportFileError extends Error {}
