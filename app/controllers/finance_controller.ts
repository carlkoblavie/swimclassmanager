import { inject } from '@adonisjs/core'
import type { HttpContext } from '@adonisjs/core/http'
import vine from '@vinejs/vine'
import School from '#models/school'
import FinanceService from '#services/finance_service'

const paymentInstructionsValidator = vine.create({
  paymentInstructions: vine.string().trim().maxLength(1000).optional(),
})

export default class FinanceController {
  /** Who owes what for one cycle (?cycle=<term id>, else the current or next one). */
  @inject()
  async index({ auth, inertia, request }: HttpContext, finance: FinanceService) {
    const schoolId = auth.getUserOrFail().activeSchoolId!
    const school = await School.findOrFail(schoolId)
    const { terms, current } = await finance.cycles(schoolId)
    const term = terms.find((t) => t.id === Number(request.qs().cycle)) ?? current

    const summary = term ? await finance.cycleSummary(schoolId, term) : null

    return inertia.render('finance/index', {
      cycles: terms.map((t) => ({
        id: t.id,
        label: t.name,
        dates: `${t.startsOn.toFormat('d LLL')} – ${t.endsOn.toFormat('d LLL yyyy')}`,
      })),
      cycleId: term?.id ?? null,
      dueOn: term?.startsOn.toFormat('d LLL yyyy') ?? null,
      totals: summary?.totals ?? { billed: 0, paid: 0, balance: 0 },
      families: summary?.families ?? [],
      // Learners who withdrew but still owe, shown only under the Withdrawn filter.
      withdrawn: summary?.withdrawn ?? { totals: { billed: 0, paid: 0, balance: 0 }, families: [] },
      paymentInstructions: school.paymentInstructions ?? '',
    })
  }

  /**
   * A spreadsheet of the families who still owe for one cycle, biggest balance first, with
   * their contacts, so staff can follow up by phone or WhatsApp. With ?withdrawn=1 it lists
   * learners who withdrew but still owe instead.
   */
  @inject()
  async defaulters({ auth, request, response }: HttpContext, finance: FinanceService) {
    const schoolId = auth.getUserOrFail().activeSchoolId!
    const { terms, current } = await finance.cycles(schoolId)
    const term = terms.find((t) => t.id === Number(request.qs().cycle)) ?? current
    const summary = term ? await finance.cycleSummary(schoolId, term) : null
    const withdrawn = request.qs().withdrawn === '1'
    const families = ((withdrawn ? summary?.withdrawn.families : summary?.families) ?? []).filter(
      (f) => f.balance > 0
    )

    const cedis = (minor: number) => (minor / 100).toFixed(2)
    const rows = [
      [
        'Family',
        'Email',
        'Phone',
        'WhatsApp',
        'Learners',
        'Plans',
        'Invoice',
        'Invoice sent',
        'Billed (GHS)',
        'Paid (GHS)',
        'Owes (GHS)',
        'Overdue',
      ],
      ...families.map((f) => [
        f.contactName,
        f.contactEmail,
        f.contactPhone,
        f.whatsapp ?? '',
        f.learners.join(', '),
        f.lines.map((line) => `${line.name}: ${line.plan}`).join('; '),
        f.invoiceReference ?? '',
        f.invoiceSentOn ?? 'Not sent',
        cedis(f.billed),
        cedis(f.paid),
        cedis(f.balance),
        f.overdue ? 'Yes' : 'No',
      ]),
    ]
    const csv = rows.map((row) => row.map(csvCell).join(',')).join('\r\n')
    const name = `${withdrawn ? 'withdrawn-owing' : 'defaulters'}-${(term?.name ?? 'cycle').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`

    response.header('Content-Type', 'text/csv; charset=utf-8')
    response.header('Content-Disposition', `attachment; filename="${name}"`)
    // The byte-order mark makes Excel read the names as UTF-8.
    return response.send(`\uFEFF${csv}\r\n`)
  }

  /** How parents pay, printed on every invoice. */
  async updatePaymentInstructions({ auth, request, response, session }: HttpContext) {
    const school = await School.findOrFail(auth.getUserOrFail().activeSchoolId!)
    const { paymentInstructions } = await request.validateUsing(paymentInstructionsValidator)
    school.paymentInstructions = paymentInstructions || null
    await school.save()

    session.flash('success', 'Saved how parents pay.')
    return response.redirect().back()
  }
}

/**
 * One spreadsheet cell: quoted when needed, and never read as a formula. Phone numbers such
 * as +233 20 000 1111 stay as they are.
 */
function csvCell(value: string) {
  const formula = /^[=@]/.test(value) || (/^[+-]/.test(value) && !/^[+-][\d\s()-]*$/.test(value))
  const safe = formula ? `'${value}` : value
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
}
