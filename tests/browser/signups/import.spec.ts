import { test } from '@japa/runner'
import app from '@adonisjs/core/services/app'
import testUtils from '@adonisjs/core/services/test_utils'
import ExcelJS from 'exceljs'
import { UserFactory } from '#database/factories/user_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import Learner from '#models/learner'
import Signup from '#models/signup'
import { joinSchool, seedRoles } from '#tests/helpers'
import { RoleName } from '#values/role'

const HEADER =
  'parent_name,parent_email,parent_phone,parent_whatsapp,registrant_role,message,learner_first_name,learner_last_name,date_of_birth,gender,relation_to_learner,nationality,residential_location,medical_info,swimming_experience'

const VALID_CSV = [
  HEADER,
  'Ama Mensah,ama.mensah@example.com,+233201234567,+233201234567,guardian,Saturdays please,Kofi,Mensah,2018-04-12,male,Mother,Ghanaian,East Legon,None,Can float',
  'Ama Mensah,AMA.MENSAH@example.com,+233201234567,+233201234567,guardian,,Esi,Mensah,2020-09-03,Female,mother,Ghanaian,East Legon,Mild asthma,',
  'Kwame Boateng,kwame@example.com,+233241112223,+233241112223,adult_learner,,Kwame,Boateng,1990-01-25,Male,self,Ghanaian,Osu,None,Never swum',
].join('\n')

function csvFile(contents: string) {
  return { name: 'signups.csv', mimeType: 'text/csv', buffer: Buffer.from(contents) }
}

async function adminOfSchool() {
  const user = await UserFactory.apply('completed').create()
  const school = await SchoolFactory.merge({ createdByUserId: user.id }).create()
  await joinSchool(user, school, RoleName.ADMINISTRATOR)
  return { user, school }
}

test.group('Sign-ups upload', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test('uploads a CSV, grouping siblings under one sign-up', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const { user, school } = await adminOfSchool()
    await browserContext.loginAs(user)

    const page = await visit(route('signups.index'))
    await page.getByRole('link', { name: 'Upload sign-ups' }).click()
    await page.assertVisible(page.getByRole('heading', { name: 'Upload sign-ups' }))
    await page.getByLabel('Spreadsheet').setInputFiles(csvFile(VALID_CSV))
    await page.getByRole('button', { name: 'Upload', exact: true }).click()

    await page.assertVisible('text=Uploaded 2 sign-up(s) with 3 learner(s).')
    await page.assertVisible(page.getByRole('heading', { name: 'Sign-ups' }))

    const signups = await Signup.query()
      .where('schoolId', school.id)
      .preload('learners')
      .orderBy('id')
    assert.lengthOf(signups, 2)
    assert.equal(signups[0].contactName, 'Ama Mensah')
    assert.equal(signups[0].registrantRole, 'guardian')
    const kofi = signups[0].learners.find((learner) => learner.firstName === 'Kofi')!
    assert.equal(kofi.gender, 'Male')
    assert.equal(kofi.relation, 'mother')
    assert.equal(kofi.dateOfBirth.toISODate(), '2018-04-12')
    assert.lengthOf(signups[0].learners, 2)
    assert.equal(signups[1].learners[0].relation, 'self')
  })

  test('re-uploading the same file adds nothing twice', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const { user, school } = await adminOfSchool()
    await browserContext.loginAs(user)

    for (const expected of [
      'text=Uploaded 2 sign-up(s) with 3 learner(s).',
      'text=Uploaded 0 sign-up(s) with 0 learner(s). 3 learner(s) were already signed up and skipped.',
    ]) {
      const page = await visit(route('signup_imports.create'))
      await page.getByLabel('Spreadsheet').setInputFiles(csvFile(VALID_CSV))
      await page.getByRole('button', { name: 'Upload', exact: true }).click()
      await page.assertVisible(expected)
    }

    const learners = await Learner.query().whereHas('signup', (query) =>
      query.where('schoolId', school.id)
    )
    assert.lengthOf(learners, 3)
  })

  test('lists row problems and uploads nothing when any row is invalid', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const { user, school } = await adminOfSchool()
    await browserContext.loginAs(user)

    const invalid = [
      HEADER,
      'Ama Mensah,ama.mensah@example.com,+233201234567,+233201234567,guardian,,Kofi,Mensah,2018-04-12,Male,mother,Ghanaian,East Legon,None,',
      'Yaw Owusu,not-an-email,+233200000000,+233200000000,guardian,,Abena,Owusu,12/31/2019,Girl,aunt,Ghanaian,Tema,,',
    ].join('\n')

    const page = await visit(route('signup_imports.create'))
    await page.getByLabel('Spreadsheet').setInputFiles(csvFile(invalid))
    await page.getByRole('button', { name: 'Upload', exact: true }).click()

    await page.assertVisible('text=Nothing was uploaded — fix these rows and upload again')
    await page.assertVisible(page.getByText('Row 3, parent_email', { exact: false }))
    await page.assertVisible(page.getByText('Row 3, gender', { exact: false }))
    await page.assertVisible(page.getByText('Row 3, relation_to_learner', { exact: false }))
    await page.assertVisible(page.getByText('Row 3, medical_info', { exact: false }))
    await page.assertVisible(page.getByText('Row 3, date_of_birth', { exact: false }))
    assert.lengthOf(await Signup.query().where('schoolId', school.id), 0)
  })

  test('uploads the Excel template filled in', async ({ visit, route, browserContext, assert }) => {
    const { user, school } = await adminOfSchool()
    await browserContext.loginAs(user)

    const workbook = new ExcelJS.Workbook()
    await workbook.xlsx.readFile(app.publicPath('templates/signup-upload-template.xlsx'))
    const sheet = workbook.getWorksheet('Signups')!
    sheet.getRow(2).values = [
      'Kwame Boateng',
      { text: 'kwame@example.com', hyperlink: 'mailto:kwame@example.com' },
      233241112223,
      '+233241112223',
      'adult_learner',
      null,
      'Kwame',
      'Boateng',
      new Date(Date.UTC(1990, 0, 25)),
      'Male',
      'self',
      'Ghanaian',
      'Osu',
      'None',
      null,
    ]
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer())

    const page = await visit(route('signup_imports.create'))
    await page.getByLabel('Spreadsheet').setInputFiles({
      name: 'signups.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer,
    })
    await page.getByRole('button', { name: 'Upload', exact: true }).click()

    await page.assertVisible('text=Uploaded 1 sign-up(s) with 1 learner(s).')
    const signup = await Signup.query()
      .where('schoolId', school.id)
      .preload('learners')
      .firstOrFail()
    assert.equal(signup.contactEmail, 'kwame@example.com')
    assert.equal(signup.contactPhone, '233241112223')
    assert.equal(signup.learners[0].dateOfBirth.toISODate(), '1990-01-25')
  })
})
