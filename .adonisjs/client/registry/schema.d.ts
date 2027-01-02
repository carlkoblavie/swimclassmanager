/* eslint-disable prettier/prettier */
/// <reference path="../manifest.d.ts" />

import type { ExtractBody, ExtractErrorResponse, ExtractQuery, ExtractQueryForGet, ExtractResponse } from '@tuyau/core/types'
import type { InferInput, SimpleError } from '@vinejs/vine/types'

export type ParamValue = string | number | bigint | boolean

export interface Registry {
  'landing': {
    methods: ["GET","HEAD"]
    pattern: '/'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: unknown
      errorResponse: unknown
    }
  }
  'home': {
    methods: ["GET","HEAD"]
    pattern: '/dashboard'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/home_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/home_controller').default['index']>>>
    }
  }
  'release.index': {
    methods: ["GET","HEAD"]
    pattern: '/release'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/release_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/release_controller').default['index']>>>
    }
  }
  'docs.index': {
    methods: ["GET","HEAD"]
    pattern: '/docs'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/docs_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/docs_controller').default['index']>>>
    }
  }
  'sign_in_links.create': {
    methods: ["GET","HEAD"]
    pattern: '/login'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/sessions_controller').default['create']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/sessions_controller').default['create']>>>
    }
  }
  'sessions.store': {
    methods: ["POST"]
    pattern: '/login'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/sign_in_link').storeSessionValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/sign_in_link').storeSessionValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/sessions_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/sessions_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'sign_in_links.store': {
    methods: ["POST"]
    pattern: '/login/magic-link'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/sign_in_link').storeSignInLinkValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/sign_in_link').storeSignInLinkValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/sign_in_links_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/sign_in_links_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'account_registrations.create': {
    methods: ["GET","HEAD"]
    pattern: '/signup'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/account_registrations_controller').default['create']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/account_registrations_controller').default['create']>>>
    }
  }
  'account_registrations.store': {
    methods: ["POST"]
    pattern: '/signup'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/account_registration').storeAccountRegistrationValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/account_registration').storeAccountRegistrationValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/account_registrations_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/account_registrations_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'agent_oauth.protected_resource': {
    methods: ["GET","HEAD"]
    pattern: '/.well-known/oauth-protected-resource'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/agent_oauth_controller').default['protectedResource']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/agent_oauth_controller').default['protectedResource']>>>
    }
  }
  'agent_oauth.protected_resource_mcp': {
    methods: ["GET","HEAD"]
    pattern: '/.well-known/oauth-protected-resource/mcp'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/agent_oauth_controller').default['protectedResource']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/agent_oauth_controller').default['protectedResource']>>>
    }
  }
  'agent_oauth.authorization_server': {
    methods: ["GET","HEAD"]
    pattern: '/.well-known/oauth-authorization-server'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/agent_oauth_controller').default['authorizationServer']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/agent_oauth_controller').default['authorizationServer']>>>
    }
  }
  'agent_oauth.register': {
    methods: ["POST"]
    pattern: '/oauth/register'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/agent_oauth_controller').default['register']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/agent_oauth_controller').default['register']>>>
    }
  }
  'agent_oauth.token': {
    methods: ["POST"]
    pattern: '/oauth/token'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/agent_oauth_controller').default['token']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/agent_oauth_controller').default['token']>>>
    }
  }
  'agent_oauth.authorize': {
    methods: ["GET","HEAD"]
    pattern: '/oauth/authorize'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/agent_oauth_controller').default['authorize']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/agent_oauth_controller').default['authorize']>>>
    }
  }
  'agent_oauth.decide': {
    methods: ["POST"]
    pattern: '/oauth/authorize'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/agent_oauth_controller').default['decide']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/agent_oauth_controller').default['decide']>>>
    }
  }
  'agent.mcp': {
    methods: ["HEAD","OPTIONS","GET","POST","PUT","PATCH","DELETE"]
    pattern: '/mcp'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/agent_mcp_controller').default['handle']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/agent_mcp_controller').default['handle']>>>
    }
  }
  'auth.verify': {
    methods: ["GET","HEAD"]
    pattern: '/auth/verify'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: ExtractQueryForGet<InferInput<(typeof import('#validators/sign_in_link').storeSessionValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/sessions_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/sessions_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'accounts.edit': {
    methods: ["GET","HEAD"]
    pattern: '/complete-profile'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/accounts_controller').default['edit']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/accounts_controller').default['edit']>>>
    }
  }
  'accounts.update': {
    methods: ["PATCH"]
    pattern: '/complete-profile'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/account').updateAccountValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/account').updateAccountValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/accounts_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/accounts_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'account_passwords.edit': {
    methods: ["GET","HEAD"]
    pattern: '/account/password'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/account_passwords_controller').default['edit']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/account_passwords_controller').default['edit']>>>
    }
  }
  'account_passwords.update': {
    methods: ["PATCH"]
    pattern: '/account/password'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/sign_in_link').updatePasswordValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/sign_in_link').updatePasswordValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/account_passwords_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/account_passwords_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'account_passwords.request': {
    methods: ["POST"]
    pattern: '/account/password/link'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/account_passwords_controller').default['request']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/account_passwords_controller').default['request']>>>
    }
  }
  'sessions.destroy': {
    methods: ["POST"]
    pattern: '/logout'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/sessions_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/sessions_controller').default['destroy']>>>
    }
  }
  'schools.create': {
    methods: ["GET","HEAD"]
    pattern: '/schools/create'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/schools_controller').default['create']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/schools_controller').default['create']>>>
    }
  }
  'schools.store': {
    methods: ["POST"]
    pattern: '/schools'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/school').storeSchoolValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/school').storeSchoolValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/schools_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/schools_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'active_schools.update': {
    methods: ["PATCH"]
    pattern: '/active-school'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/active_school').updateActiveSchoolValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/active_school').updateActiveSchoolValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/active_schools_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/active_schools_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'members.index': {
    methods: ["GET","HEAD"]
    pattern: '/members'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/members_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/members_controller').default['index']>>>
    }
  }
  'members.disable': {
    methods: ["POST"]
    pattern: '/members/:id/disable'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/members_controller').default['disable']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/members_controller').default['disable']>>>
    }
  }
  'members.enable': {
    methods: ["POST"]
    pattern: '/members/:id/enable'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/members_controller').default['enable']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/members_controller').default['enable']>>>
    }
  }
  'invitations.create': {
    methods: ["GET","HEAD"]
    pattern: '/invitations/create'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/invitations_controller').default['create']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/invitations_controller').default['create']>>>
    }
  }
  'invitations.store': {
    methods: ["POST"]
    pattern: '/invitations'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/invitation').storeInvitationValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/invitation').storeInvitationValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/invitations_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/invitations_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'memberships.store': {
    methods: ["GET","HEAD"]
    pattern: '/invitations/:token'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { token: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/memberships_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/memberships_controller').default['store']>>>
    }
  }
  'signups.create': {
    methods: ["GET","HEAD"]
    pattern: '/register/:organisationSlug/:schoolSlug'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { organisationSlug: ParamValue; schoolSlug: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/signups_controller').default['create']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/signups_controller').default['create']>>>
    }
  }
  'signups.store': {
    methods: ["POST"]
    pattern: '/register/:organisationSlug/:schoolSlug'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/signup').storeSignupValidator)>>
      paramsTuple: [ParamValue, ParamValue]
      params: { organisationSlug: ParamValue; schoolSlug: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/signup').storeSignupValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/signups_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/signups_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'customer_plans.index': {
    methods: ["GET","HEAD"]
    pattern: '/api/register/:organisationSlug/:schoolSlug/plans'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { organisationSlug: ParamValue; schoolSlug: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/customer_plans_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/customer_plans_controller').default['index']>>>
    }
  }
  'customer_purchases.store': {
    methods: ["POST"]
    pattern: '/api/register/:organisationSlug/:schoolSlug/purchases'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/customer_purchase').initializeCustomerPurchaseValidator)>>
      paramsTuple: [ParamValue, ParamValue]
      params: { organisationSlug: ParamValue; schoolSlug: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/customer_purchase').initializeCustomerPurchaseValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/customer_purchases_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/customer_purchases_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'customer_purchases.verify': {
    methods: ["GET","HEAD"]
    pattern: '/api/register/:organisationSlug/:schoolSlug/purchases/verify'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { organisationSlug: ParamValue; schoolSlug: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/customer_purchases_controller').default['verify']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/customer_purchases_controller').default['verify']>>>
    }
  }
  'customer_plans.show': {
    methods: ["GET","HEAD"]
    pattern: '/api/register/:organisationSlug/:schoolSlug/programs/:programId/levels'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue, ParamValue]
      params: { organisationSlug: ParamValue; schoolSlug: ParamValue; programId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/customer_plans_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/customer_plans_controller').default['show']>>>
    }
  }
  'api.accounts.store': {
    methods: ["POST"]
    pattern: '/api/accounts'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/account_registration').storeApiAccountValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/account_registration').storeApiAccountValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/account_registrations_controller').default['storeApi']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/account_registrations_controller').default['storeApi']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'paystack_webhooks.store': {
    methods: ["POST"]
    pattern: '/api/paystack/webhook'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/paystack_webhooks_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/paystack_webhooks_controller').default['store']>>>
    }
  }
  'signups.index': {
    methods: ["GET","HEAD"]
    pattern: '/signups'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/signups_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/signups_controller').default['index']>>>
    }
  }
  'signups.register': {
    methods: ["POST"]
    pattern: '/signups'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/customer_purchase').initializeCustomerPurchaseValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/customer_purchase').initializeCustomerPurchaseValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/signups_controller').default['register']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/signups_controller').default['register']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'signup_imports.create': {
    methods: ["GET","HEAD"]
    pattern: '/signups/import'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/signup_imports_controller').default['create']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/signup_imports_controller').default['create']>>>
    }
  }
  'signup_imports.store': {
    methods: ["POST"]
    pattern: '/signups/import'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/signup').signupImportFileValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/signup').signupImportFileValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/signup_imports_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/signup_imports_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'signups.update': {
    methods: ["PATCH"]
    pattern: '/signups/:id'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/signup').recordPartPaymentValidator)>|InferInput<(typeof import('#validators/signup').updateSignupValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/signup').recordPartPaymentValidator)>|InferInput<(typeof import('#validators/signup').updateSignupValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/signups_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/signups_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'signups.add_plans': {
    methods: ["POST"]
    pattern: '/signups/:id/plans'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/signup').addSignupPlansValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/signup').addSignupPlansValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/signups_controller').default['addPlans']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/signups_controller').default['addPlans']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'signups.update_contact': {
    methods: ["PATCH"]
    pattern: '/signups/:id/contact'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/signup').updateSignupContactValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/signup').updateSignupContactValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/signups_controller').default['updateContact']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/signups_controller').default['updateContact']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'learners.update': {
    methods: ["PATCH"]
    pattern: '/signups/learners/:id'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/signup').updateLearnerValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/signup').updateLearnerValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/learners_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/learners_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'learners.offboard': {
    methods: ["POST"]
    pattern: '/signups/learners/:id/offboard'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/signup').offboardLearnerValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/signup').offboardLearnerValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/learners_controller').default['offboard']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/learners_controller').default['offboard']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'signups.withdraw': {
    methods: ["POST"]
    pattern: '/signups/:id/withdraw'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/signup').offboardLearnerValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/signup').offboardLearnerValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/signups_controller').default['withdraw']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/signups_controller').default['withdraw']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'learners.undo_offboard': {
    methods: ["DELETE"]
    pattern: '/signups/learners/:id/offboard'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/learners_controller').default['undoOffboarding']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/learners_controller').default['undoOffboarding']>>>
    }
  }
  'finance.index': {
    methods: ["GET","HEAD"]
    pattern: '/finance'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/finance_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/finance_controller').default['index']>>>
    }
  }
  'finance.defaulters': {
    methods: ["GET","HEAD"]
    pattern: '/finance/defaulters.csv'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/finance_controller').default['defaulters']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/finance_controller').default['defaulters']>>>
    }
  }
  'finance.payment_instructions': {
    methods: ["PATCH"]
    pattern: '/finance/payment-instructions'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/finance_controller').default['updatePaymentInstructions']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/finance_controller').default['updatePaymentInstructions']>>>
    }
  }
  'enrolment.index': {
    methods: ["GET","HEAD"]
    pattern: '/enrolment'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/enrolments_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/enrolments_controller').default['index']>>>
    }
  }
  'learners.show': {
    methods: ["GET","HEAD"]
    pattern: '/learners/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/learners_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/learners_controller').default['show']>>>
    }
  }
  'enrolment.place': {
    methods: ["POST"]
    pattern: '/enrolment/place'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/enrolment').placeLearnersValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/enrolment').placeLearnersValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/enrolments_controller').default['place']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/enrolments_controller').default['place']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'enrolment.withdraw': {
    methods: ["POST"]
    pattern: '/enrolment/withdraw'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/enrolment').withdrawLearnerValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/enrolment').withdrawLearnerValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/enrolments_controller').default['withdraw']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/enrolments_controller').default['withdraw']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'enrolment.pause': {
    methods: ["POST"]
    pattern: '/enrolment/pause'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/enrolment').pauseEnrollmentValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/enrolment').pauseEnrollmentValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/enrolments_controller').default['pause']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/enrolments_controller').default['pause']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'enrolment.resume': {
    methods: ["POST"]
    pattern: '/enrolment/resume'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/enrolment').resumeEnrollmentValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/enrolment').resumeEnrollmentValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/enrolments_controller').default['resume']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/enrolments_controller').default['resume']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'enrolment.assign_stages': {
    methods: ["POST"]
    pattern: '/enrolment/stages'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/enrolment').assignStagesValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/enrolment').assignStagesValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/enrolments_controller').default['assignStages']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/enrolments_controller').default['assignStages']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'enrolment.remove_stages': {
    methods: ["POST"]
    pattern: '/enrolment/stages/remove'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/enrolment').clearStagesValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/enrolment').clearStagesValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/enrolments_controller').default['removeStages']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/enrolments_controller').default['removeStages']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'enrolment.advance_stage': {
    methods: ["POST"]
    pattern: '/enrolment/advance'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/enrolment').advanceStageValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/enrolment').advanceStageValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/enrolments_controller').default['advanceStage']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/enrolments_controller').default['advanceStage']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'enrollment_plans.move_cycle': {
    methods: ["PATCH"]
    pattern: '/enrollment-plans/:id/cycle'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/enrollment_plan_cycles_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/enrollment_plan_cycles_controller').default['update']>>>
    }
  }
  'programs.index': {
    methods: ["GET","HEAD"]
    pattern: '/programs'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: ExtractQueryForGet<InferInput<(typeof import('#validators/program').programSelectionValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/programs_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/programs_controller').default['index']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'programs.create': {
    methods: ["GET","HEAD"]
    pattern: '/programs/create'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/programs_controller').default['create']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/programs_controller').default['create']>>>
    }
  }
  'programs.store': {
    methods: ["POST"]
    pattern: '/programs'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/program').programSelectionValidator)>|InferInput<(typeof import('#validators/program').storeProgramValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/program').programSelectionValidator)>|InferInput<(typeof import('#validators/program').storeProgramValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/programs_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/programs_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'programs.show': {
    methods: ["GET","HEAD"]
    pattern: '/programs/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQueryForGet<InferInput<(typeof import('#validators/program').programSelectionValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/programs_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/programs_controller').default['show']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'programs.edit': {
    methods: ["GET","HEAD"]
    pattern: '/programs/:id/edit'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQueryForGet<InferInput<(typeof import('#validators/program').programSelectionValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/programs_controller').default['edit']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/programs_controller').default['edit']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'programs.update': {
    methods: ["PUT","PATCH"]
    pattern: '/programs/:id'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/program').programSelectionValidator)>|InferInput<(typeof import('#validators/program').updateProgramValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/program').programSelectionValidator)>|InferInput<(typeof import('#validators/program').updateProgramValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/programs_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/programs_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'programs.destroy': {
    methods: ["DELETE"]
    pattern: '/programs/:id'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/program').programSelectionValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/program').programSelectionValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/programs_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/programs_controller').default['destroy']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'levels.show': {
    methods: ["GET","HEAD"]
    pattern: '/levels/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQueryForGet<InferInput<(typeof import('#validators/program').programSelectionValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/levels_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/levels_controller').default['show']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'level_settings.update': {
    methods: ["PATCH"]
    pattern: '/levels/:id/settings'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/level_setting').updateLevelSettingsValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/level_setting').updateLevelSettingsValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/level_settings_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/level_settings_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'level_instructors.update': {
    methods: ["PATCH"]
    pattern: '/levels/:id/instructors'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/swimming_class').assignLevelInstructorsValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/swimming_class').assignLevelInstructorsValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/level_instructors_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/level_instructors_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'level_curricula.update': {
    methods: ["PUT"]
    pattern: '/levels/:id/curriculum'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/level').updateLevelCurriculumValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/level').updateLevelCurriculumValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/level_curricula_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/level_curricula_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'plans.index': {
    methods: ["GET","HEAD"]
    pattern: '/plans'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/plans_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/plans_controller').default['index']>>>
    }
  }
  'plans.create': {
    methods: ["GET","HEAD"]
    pattern: '/plans/create'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: ExtractQueryForGet<InferInput<(typeof import('#validators/plan').newPlanQueryValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/plans_controller').default['create']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/plans_controller').default['create']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'plans.store': {
    methods: ["POST"]
    pattern: '/plans'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/plan').planValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/plan').planValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/plans_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/plans_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'plans.edit': {
    methods: ["GET","HEAD"]
    pattern: '/plans/:id/edit'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/plans_controller').default['edit']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/plans_controller').default['edit']>>>
    }
  }
  'plans.update': {
    methods: ["PUT","PATCH"]
    pattern: '/plans/:id'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/plan').planValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/plan').planValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/plans_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/plans_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'plans.destroy': {
    methods: ["DELETE"]
    pattern: '/plans/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/plans_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/plans_controller').default['destroy']>>>
    }
  }
  'swim_years.index': {
    methods: ["GET","HEAD"]
    pattern: '/settings/swim-years'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/swim_years_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/swim_years_controller').default['index']>>>
    }
  }
  'swim_years.store': {
    methods: ["POST"]
    pattern: '/settings/swim-years'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/swim_year').storeSwimYearValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/swim_year').storeSwimYearValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/swim_years_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/swim_years_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'swim_years.update': {
    methods: ["PUT","PATCH"]
    pattern: '/settings/swim-years/:id'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/swim_year').updateSwimYearValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/swim_year').updateSwimYearValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/swim_years_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/swim_years_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'swim_years.destroy': {
    methods: ["DELETE"]
    pattern: '/settings/swim-years/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/swim_years_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/swim_years_controller').default['destroy']>>>
    }
  }
  'school_age_groups.store': {
    methods: ["POST"]
    pattern: '/settings/age-groups'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/bank').storeSchoolAgeGroupValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/bank').storeSchoolAgeGroupValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/school_age_groups_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/school_age_groups_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'school_age_groups.update': {
    methods: ["PUT","PATCH"]
    pattern: '/settings/age-groups/:id'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/bank').updateSchoolAgeGroupValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/bank').updateSchoolAgeGroupValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/school_age_groups_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/school_age_groups_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'school_age_groups.destroy': {
    methods: ["DELETE"]
    pattern: '/settings/age-groups/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/school_age_groups_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/school_age_groups_controller').default['destroy']>>>
    }
  }
  'lesson_phases.store': {
    methods: ["POST"]
    pattern: '/settings/lesson-phases'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/bank').storeLessonPhaseValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/bank').storeLessonPhaseValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/lesson_phases_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/lesson_phases_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'lesson_phases.update': {
    methods: ["PATCH"]
    pattern: '/settings/lesson-phases/:id'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/bank').updateLessonPhaseValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/bank').updateLessonPhaseValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/lesson_phases_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/lesson_phases_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'lesson_phases.move': {
    methods: ["POST"]
    pattern: '/settings/lesson-phases/:id/move'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/bank').moveLessonPhaseValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/bank').moveLessonPhaseValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/lesson_phases_controller').default['move']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/lesson_phases_controller').default['move']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'agent_access.index': {
    methods: ["GET","HEAD"]
    pattern: '/settings/agent-access'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/agent_access_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/agent_access_controller').default['index']>>>
    }
  }
  'agent_access.revoke': {
    methods: ["POST"]
    pattern: '/settings/agent-access/:id/revoke'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/agent_access_controller').default['revoke']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/agent_access_controller').default['revoke']>>>
    }
  }
  'skill_bank.index': {
    methods: ["GET","HEAD"]
    pattern: '/skill-bank'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/skill_bank_skills_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/skill_bank_skills_controller').default['index']>>>
    }
  }
  'skill_bank.store': {
    methods: ["POST"]
    pattern: '/skill-bank'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/bank').storeSkillBankSkillValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/bank').storeSkillBankSkillValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/skill_bank_skills_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/skill_bank_skills_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'skill_bank.update': {
    methods: ["PUT","PATCH"]
    pattern: '/skill-bank/:id'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/bank').updateSkillBankSkillValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/bank').updateSkillBankSkillValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/skill_bank_skills_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/skill_bank_skills_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'skill_bank.destroy': {
    methods: ["DELETE"]
    pattern: '/skill-bank/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/skill_bank_skills_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/skill_bank_skills_controller').default['destroy']>>>
    }
  }
  'skill_bank.unarchive': {
    methods: ["POST"]
    pattern: '/skill-bank/:id/unarchive'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/skill_bank_skills_controller').default['unarchive']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/skill_bank_skills_controller').default['unarchive']>>>
    }
  }
  'bank_packs.index': {
    methods: ["GET","HEAD"]
    pattern: '/bank-packs'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/bank_packs_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/bank_packs_controller').default['index']>>>
    }
  }
  'bank_packs.update': {
    methods: ["PUT","PATCH"]
    pattern: '/bank-packs/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/bank_packs_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/bank_packs_controller').default['update']>>>
    }
  }
  'skill_bank_families.store': {
    methods: ["POST"]
    pattern: '/skill-bank-families'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/bank').storeSkillBankFamilyValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/bank').storeSkillBankFamilyValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/skill_bank_families_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/skill_bank_families_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'skill_bank_families.update': {
    methods: ["PUT","PATCH"]
    pattern: '/skill-bank-families/:id'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/bank').updateSkillBankFamilyValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/bank').updateSkillBankFamilyValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/skill_bank_families_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/skill_bank_families_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'skill_bank_families.destroy': {
    methods: ["DELETE"]
    pattern: '/skill-bank-families/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/skill_bank_families_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/skill_bank_families_controller').default['destroy']>>>
    }
  }
  'activity_bank.index': {
    methods: ["GET","HEAD"]
    pattern: '/activity-bank'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/activity_bank_activities_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/activity_bank_activities_controller').default['index']>>>
    }
  }
  'activity_bank.store': {
    methods: ["POST"]
    pattern: '/activity-bank'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/bank').storeSchoolActivityValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/bank').storeSchoolActivityValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/activity_bank_activities_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/activity_bank_activities_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'activity_bank.update': {
    methods: ["PUT","PATCH"]
    pattern: '/activity-bank/:id'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/bank').updateSchoolActivityValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/bank').updateSchoolActivityValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/activity_bank_activities_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/activity_bank_activities_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'activity_bank.destroy': {
    methods: ["DELETE"]
    pattern: '/activity-bank/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/activity_bank_activities_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/activity_bank_activities_controller').default['destroy']>>>
    }
  }
  'activity_bank_categories.store': {
    methods: ["POST"]
    pattern: '/activity-bank-categories'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/bank').storeSchoolActivityCategoryValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/bank').storeSchoolActivityCategoryValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/activity_bank_categories_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/activity_bank_categories_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'activity_bank_categories.update': {
    methods: ["PUT","PATCH"]
    pattern: '/activity-bank-categories/:id'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/bank').updateSchoolActivityCategoryValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/bank').updateSchoolActivityCategoryValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/activity_bank_categories_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/activity_bank_categories_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'activity_bank_categories.destroy': {
    methods: ["DELETE"]
    pattern: '/activity-bank-categories/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/activity_bank_categories_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/activity_bank_categories_controller').default['destroy']>>>
    }
  }
  'activity_bank_tags.store': {
    methods: ["POST"]
    pattern: '/activity-bank-tags'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/bank').storeSchoolActivityTagValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/bank').storeSchoolActivityTagValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/activity_bank_tags_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/activity_bank_tags_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'activity_bank_tags.update': {
    methods: ["PUT","PATCH"]
    pattern: '/activity-bank-tags/:id'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/bank').updateSchoolActivityTagValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/bank').updateSchoolActivityTagValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/activity_bank_tags_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/activity_bank_tags_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'activity_bank_tags.destroy': {
    methods: ["DELETE"]
    pattern: '/activity-bank-tags/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/activity_bank_tags_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/activity_bank_tags_controller').default['destroy']>>>
    }
  }
  'curricula.index': {
    methods: ["GET","HEAD"]
    pattern: '/curriculum'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/curricula_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/curricula_controller').default['index']>>>
    }
  }
  'curricula.store': {
    methods: ["POST"]
    pattern: '/curriculum'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/curriculum').storeCurriculumValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/curriculum').storeCurriculumValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/curricula_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/curricula_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'curricula.show': {
    methods: ["GET","HEAD"]
    pattern: '/curriculum/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/curricula_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/curricula_controller').default['show']>>>
    }
  }
  'curricula.update': {
    methods: ["PUT","PATCH"]
    pattern: '/curriculum/:id'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/curriculum').updateCurriculumValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/curriculum').updateCurriculumValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/curricula_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/curricula_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'curricula.destroy': {
    methods: ["DELETE"]
    pattern: '/curriculum/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/curricula_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/curricula_controller').default['destroy']>>>
    }
  }
  'curriculum_stages.store': {
    methods: ["POST"]
    pattern: '/curriculum/:curriculumId/stages'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/curriculum').storeCurriculumStageValidator)>>
      paramsTuple: [ParamValue]
      params: { curriculumId: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/curriculum').storeCurriculumStageValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/curriculum_stages_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/curriculum_stages_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'curriculum_stages.show': {
    methods: ["GET","HEAD"]
    pattern: '/curriculum-stages/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/curriculum_stages_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/curriculum_stages_controller').default['show']>>>
    }
  }
  'curriculum_stages.update': {
    methods: ["PUT","PATCH"]
    pattern: '/curriculum-stages/:id'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/curriculum').updateCurriculumStageValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/curriculum').updateCurriculumStageValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/curriculum_stages_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/curriculum_stages_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'curriculum_stages.destroy': {
    methods: ["DELETE"]
    pattern: '/curriculum-stages/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/curriculum_stages_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/curriculum_stages_controller').default['destroy']>>>
    }
  }
  'curriculum_stage_skills.store': {
    methods: ["POST"]
    pattern: '/curriculum-stages/:stageId/skills'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/curriculum').storeCurriculumStageSkillValidator)>>
      paramsTuple: [ParamValue]
      params: { stageId: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/curriculum').storeCurriculumStageSkillValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/curriculum_stage_skills_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/curriculum_stage_skills_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'curriculum_stage_skills.destroy': {
    methods: ["DELETE"]
    pattern: '/curriculum-stages/:stageId/skills/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { stageId: ParamValue; id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/curriculum_stage_skills_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/curriculum_stage_skills_controller').default['destroy']>>>
    }
  }
  'curriculum_placements.store': {
    methods: ["POST"]
    pattern: '/curriculum-stages/:stageId/placements'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/curriculum').storeCurriculumPlacementValidator)>>
      paramsTuple: [ParamValue]
      params: { stageId: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/curriculum').storeCurriculumPlacementValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/curriculum_placements_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/curriculum_placements_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'curriculum_placements.show': {
    methods: ["GET","HEAD"]
    pattern: '/curriculum-placements/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/curriculum_placements_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/curriculum_placements_controller').default['show']>>>
    }
  }
  'curriculum_placements.update': {
    methods: ["PUT","PATCH"]
    pattern: '/curriculum-placements/:id'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/curriculum').updateCurriculumPlacementValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/curriculum').updateCurriculumPlacementValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/curriculum_placements_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/curriculum_placements_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'curriculum_placements.destroy': {
    methods: ["DELETE"]
    pattern: '/curriculum-placements/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/curriculum_placements_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/curriculum_placements_controller').default['destroy']>>>
    }
  }
  'curriculum_classes.index': {
    methods: ["GET","HEAD"]
    pattern: '/curriculum-classes'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/curriculum_classes_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/curriculum_classes_controller').default['index']>>>
    }
  }
  'curriculum_classes.store': {
    methods: ["POST"]
    pattern: '/curriculum-classes'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/curriculum').storeCurriculumClassValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/curriculum').storeCurriculumClassValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/curriculum_classes_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/curriculum_classes_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'curriculum_classes.show': {
    methods: ["GET","HEAD"]
    pattern: '/curriculum-classes/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/curriculum_classes_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/curriculum_classes_controller').default['show']>>>
    }
  }
  'curriculum_classes.update': {
    methods: ["PUT","PATCH"]
    pattern: '/curriculum-classes/:id'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/curriculum').updateCurriculumClassValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/curriculum').updateCurriculumClassValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/curriculum_classes_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/curriculum_classes_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'curriculum_classes.destroy': {
    methods: ["DELETE"]
    pattern: '/curriculum-classes/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/curriculum_classes_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/curriculum_classes_controller').default['destroy']>>>
    }
  }
  'curriculum_class_goals.store': {
    methods: ["POST"]
    pattern: '/curriculum-classes/:classId/goals'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/curriculum').curriculumClassGoalValidator)>>
      paramsTuple: [ParamValue]
      params: { classId: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/curriculum').curriculumClassGoalValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/curriculum_class_goals_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/curriculum_class_goals_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'curriculum_class_goals.update': {
    methods: ["PUT","PATCH"]
    pattern: '/curriculum-class-goals/:id'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/curriculum').curriculumClassGoalValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/curriculum').curriculumClassGoalValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/curriculum_class_goals_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/curriculum_class_goals_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'curriculum_class_goals.destroy': {
    methods: ["DELETE"]
    pattern: '/curriculum-class-goals/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/curriculum_class_goals_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/curriculum_class_goals_controller').default['destroy']>>>
    }
  }
  'curriculum_class_skills.store': {
    methods: ["POST"]
    pattern: '/curriculum-classes/:classId/skills'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/curriculum').storeCurriculumClassSkillValidator)>>
      paramsTuple: [ParamValue]
      params: { classId: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/curriculum').storeCurriculumClassSkillValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/curriculum_class_skills_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/curriculum_class_skills_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'curriculum_class_skills.destroy': {
    methods: ["DELETE"]
    pattern: '/curriculum-classes/:classId/skills/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { classId: ParamValue; id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/curriculum_class_skills_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/curriculum_class_skills_controller').default['destroy']>>>
    }
  }
  'curriculum_class_prerequisites.store': {
    methods: ["POST"]
    pattern: '/curriculum-classes/:classId/prerequisites'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/curriculum').storeCurriculumClassPrerequisiteValidator)>>
      paramsTuple: [ParamValue]
      params: { classId: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/curriculum').storeCurriculumClassPrerequisiteValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/curriculum_class_prerequisites_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/curriculum_class_prerequisites_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'curriculum_class_prerequisites.destroy': {
    methods: ["DELETE"]
    pattern: '/curriculum-classes/:classId/prerequisites/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { classId: ParamValue; id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/curriculum_class_prerequisites_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/curriculum_class_prerequisites_controller').default['destroy']>>>
    }
  }
  'swimming_classes.index': {
    methods: ["GET","HEAD"]
    pattern: '/classes'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/swimming_classes_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/swimming_classes_controller').default['index']>>>
    }
  }
  'swimming_classes.show': {
    methods: ["GET","HEAD"]
    pattern: '/classes/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQueryForGet<InferInput<(typeof import('#validators/program').programSelectionValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/swimming_classes_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/swimming_classes_controller').default['show']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'class_lessons.store': {
    methods: ["POST"]
    pattern: '/classes/:id/lessons'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/swimming_class').storeClassLessonValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/swimming_class').storeClassLessonValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/class_lessons_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/class_lessons_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'lessons.index': {
    methods: ["GET","HEAD"]
    pattern: '/lessons'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/lesson_schedules_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/lesson_schedules_controller').default['index']>>>
    }
  }
  'lessons.store': {
    methods: ["POST"]
    pattern: '/lessons'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/swimming_class').generateClassLessonsValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/swimming_class').generateClassLessonsValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/lesson_schedules_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/lesson_schedules_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'class_lessons.update': {
    methods: ["PATCH"]
    pattern: '/class-lessons/:id'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/swimming_class').storeClassLessonValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/swimming_class').storeClassLessonValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/class_lessons_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/class_lessons_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'class_lessons.activities_update': {
    methods: ["PATCH"]
    pattern: '/class-lessons/:id/activities'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/swimming_class').updateLessonActivitiesValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/swimming_class').updateLessonActivitiesValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/class_lessons_controller').default['updateActivities']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/class_lessons_controller').default['updateActivities']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'class_lessons.copy_activities': {
    methods: ["POST"]
    pattern: '/class-lessons/:id/copy-activities'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/swimming_class').copyLessonActivitiesValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/swimming_class').copyLessonActivitiesValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/class_lessons_controller').default['copyActivities']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/class_lessons_controller').default['copyActivities']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'class_lessons.update_plan': {
    methods: ["PATCH"]
    pattern: '/class-lessons/:id/plan'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/swimming_class').updateLessonPlanValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/swimming_class').updateLessonPlanValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/class_lessons_controller').default['updatePlan']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/class_lessons_controller').default['updatePlan']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'class_lessons.submit_plan': {
    methods: ["POST"]
    pattern: '/class-lessons/:id/plan/submit'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/class_lessons_controller').default['submitPlan']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/class_lessons_controller').default['submitPlan']>>>
    }
  }
  'class_lessons.approve_plan': {
    methods: ["POST"]
    pattern: '/class-lessons/:id/plan/approve'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/class_lessons_controller').default['approvePlan']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/class_lessons_controller').default['approvePlan']>>>
    }
  }
  'class_lessons.send_back_plan': {
    methods: ["POST"]
    pattern: '/class-lessons/:id/plan/send-back'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/swimming_class').sendBackLessonPlanValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/swimming_class').sendBackLessonPlanValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/class_lessons_controller').default['sendBackPlan']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/class_lessons_controller').default['sendBackPlan']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'class_lessons.debrief': {
    methods: ["POST"]
    pattern: '/class-lessons/:id/debrief'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/swimming_class').saveLessonDebriefValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/swimming_class').saveLessonDebriefValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/class_lessons_controller').default['saveDebrief']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/class_lessons_controller').default['saveDebrief']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'class_lessons.destroy': {
    methods: ["DELETE"]
    pattern: '/class-lessons/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/class_lessons_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/class_lessons_controller').default['destroy']>>>
    }
  }
  'lesson_bookings.store': {
    methods: ["POST"]
    pattern: '/class-lessons/:id/bookings'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/swimming_class').bookLessonValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/swimming_class').bookLessonValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/lesson_bookings_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/lesson_bookings_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'lesson_bookings.destroy': {
    methods: ["DELETE"]
    pattern: '/class-lessons/:id/bookings/:enrollmentId'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { id: ParamValue; enrollmentId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/lesson_bookings_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/lesson_bookings_controller').default['destroy']>>>
    }
  }
  'lesson_bookings.store_slot': {
    methods: ["POST"]
    pattern: '/classes/:id/slot-bookings'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/swimming_class').bookSlotValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/swimming_class').bookSlotValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/lesson_bookings_controller').default['storeSlot']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/lesson_bookings_controller').default['storeSlot']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'attendance.show': {
    methods: ["GET","HEAD"]
    pattern: '/class-lessons/:id/attendance'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/attendance_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/attendance_controller').default['show']>>>
    }
  }
  'attendance.save': {
    methods: ["POST"]
    pattern: '/class-lessons/:id/attendance'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/attendance').saveAttendanceValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/attendance').saveAttendanceValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/attendance_controller').default['save']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/attendance_controller').default['save']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'home.lesson_plan': {
    methods: ["GET","HEAD"]
    pattern: '/dashboard/lessons/:id/plan'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/home_controller').default['lessonPlan']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/home_controller').default['lessonPlan']>>>
    }
  }
  'learner_progress.show': {
    methods: ["GET","HEAD"]
    pattern: '/dashboard/learners/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/learner_progress_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/learner_progress_controller').default['show']>>>
    }
  }
  'learner_progress.reflection': {
    methods: ["POST"]
    pattern: '/dashboard/learners/:id/reflections'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/learner_progress').saveReflectionValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/learner_progress').saveReflectionValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/learner_progress_controller').default['saveReflection']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/learner_progress_controller').default['saveReflection']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'learner_progress.comment': {
    methods: ["POST"]
    pattern: '/dashboard/learners/:id/comment'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/learner_progress').saveCommentValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/learner_progress').saveCommentValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/learner_progress_controller').default['saveComment']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/learner_progress_controller').default['saveComment']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'learner_progress.assessment': {
    methods: ["POST"]
    pattern: '/dashboard/learners/:id/assessment'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/learner_progress').submitAssessmentValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/learner_progress').submitAssessmentValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/learner_progress_controller').default['submitAssessment']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/learner_progress_controller').default['submitAssessment']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'learner_progress.placement': {
    methods: ["POST"]
    pattern: '/dashboard/learners/:id/placement'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/learner_progress').confirmPlacementValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/learner_progress').confirmPlacementValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/learner_progress_controller').default['confirmPlacement']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/learner_progress_controller').default['confirmPlacement']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'learner_progress.follow_up': {
    methods: ["POST"]
    pattern: '/dashboard/learners/:id/follow-ups'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/learner_progress').sendFollowUpValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/learner_progress').sendFollowUpValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/learner_progress_controller').default['sendFollowUp']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/learner_progress_controller').default['sendFollowUp']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'incident_reports.store': {
    methods: ["POST"]
    pattern: '/incident-reports'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/learner_progress').storeIncidentValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/learner_progress').storeIncidentValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/incident_reports_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/incident_reports_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'incident_reports.review': {
    methods: ["POST"]
    pattern: '/incident-reports/:id/review'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/incident_reports_controller').default['review']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/incident_reports_controller').default['review']>>>
    }
  }
}
