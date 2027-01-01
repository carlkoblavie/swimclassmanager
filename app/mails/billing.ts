import env from '#start/env'
import { BaseMail } from '@adonisjs/mail'
import { formatMoney, type BillLine } from '#services/finance_service'
import type { DateTime } from 'luxon'

/** What both emails show: the school, the family, and each learner's line. */
type Statement = {
  schoolName: string
  paymentInstructions: string | null
  contactName: string
  contactEmail: string
  reference: string
  lines: BillLine[]
  billed: number
  paid: number
  balance: number
}

function lineView(line: BillLine) {
  return {
    learner: line.learnerName,
    item: [line.levelName, line.planName].filter(Boolean).join(' · '),
    cycle: line.cycleName,
    amount: formatMoney(line.amount),
  }
}

function statementView(statement: Statement) {
  return {
    schoolName: statement.schoolName,
    firstName: statement.contactName.split(' ')[0],
    reference: statement.reference,
    lines: statement.lines.map(lineView),
    billed: formatMoney(statement.billed),
    paid: formatMoney(statement.paid),
    balance: formatMoney(statement.balance),
    hasPaid: statement.paid > 0,
    paymentInstructions: statement.paymentInstructions?.trim() || null,
  }
}

abstract class SchoolMail extends BaseMail {
  constructor(
    protected statement: Statement,
    protected replyToEmail: string
  ) {
    super()
  }

  protected address() {
    this.message
      .to(this.statement.contactEmail)
      .from(env.get('MAIL_FROM_ADDRESS'), `${this.statement.schoolName} via Swim Class Manager`)
      .replyTo(this.replyToEmail)
  }
}

/** A family's invoice: each learner's plan and cycle, what is paid, and how to pay the rest. */
export class InvoiceMail extends SchoolMail {
  constructor(
    statement: Statement,
    replyToEmail: string,
    private dates: { issuedOn: DateTime; dueOn: DateTime | null }
  ) {
    super(statement, replyToEmail)
    this.subject = `Invoice ${statement.reference} from ${statement.schoolName}`
  }

  prepare() {
    this.address()
    const { issuedOn, dueOn } = this.dates
    // An invoice for a cycle that has already started is due straight away.
    const due =
      dueOn && dueOn.startOf('day') > issuedOn.startOf('day')
        ? `Due ${dueOn.toFormat('d LLL yyyy')}`
        : 'Due on receipt'
    const view = {
      ...statementView(this.statement),
      datesLine: `Issued ${issuedOn.toFormat('d LLL yyyy')} · ${due}`,
    }
    this.message.htmlView('emails/invoice_html', view).textView('emails/invoice_text', view)
  }
}

/** Confirms one payment, and what is still owed on the invoice after it. */
export class ReceiptMail extends SchoolMail {
  constructor(
    statement: Statement,
    replyToEmail: string,
    private payment: { amount: number; receivedOn: DateTime; forWhat: string }
  ) {
    super(statement, replyToEmail)
    this.subject = `Receipt for ${formatMoney(payment.amount)} from ${statement.schoolName}`
  }

  prepare() {
    this.address()
    const view = {
      ...statementView(this.statement),
      received: formatMoney(this.payment.amount),
      receivedOn: this.payment.receivedOn.toFormat('d LLL yyyy'),
      forWhat: this.payment.forWhat,
      settled: this.statement.balance === 0,
    }
    this.message.htmlView('emails/receipt_html', view).textView('emails/receipt_text', view)
  }
}
