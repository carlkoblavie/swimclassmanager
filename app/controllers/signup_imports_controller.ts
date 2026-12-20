import { inject } from '@adonisjs/core'
import type { HttpContext } from '@adonisjs/core/http'
import SignupImportService, { SIGNUP_IMPORT_COLUMNS } from '#services/signup_import_service'
import { signupImportFileValidator } from '#validators/signup'

export default class SignupImportsController {
  async create({ inertia, session }: HttpContext) {
    return inertia.render('signups/import', {
      columns: [...SIGNUP_IMPORT_COLUMNS],
      importErrors: (session.flashMessages.get('importErrors') as string[] | undefined) ?? [],
    })
  }

  @inject()
  async store({ auth, request, response, session }: HttpContext, imports: SignupImportService) {
    const schoolId = auth.getUserOrFail().activeSchoolId!
    const { file } = await request.validateUsing(signupImportFileValidator)

    const result = await imports.import(schoolId, file.tmpPath!, file.extname!)
    if (!result.ok) {
      session.flash('importErrors', result.errors)
      session.flash('error', 'Nothing was uploaded. Fix the rows listed and try again.')
      return response.redirect().toRoute('signup_imports.create')
    }

    const skipped =
      result.skipped > 0 ? ` ${result.skipped} learner(s) were already signed up and skipped.` : ''
    session.flash(
      'success',
      `Uploaded ${result.signups} sign-up(s) with ${result.learners} learner(s).${skipped}`
    )
    return response.redirect().toRoute('signups.index')
  }
}
