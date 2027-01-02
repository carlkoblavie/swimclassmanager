import '@adonisjs/inertia/types'

import type React from 'react'
import type { Prettify } from '@adonisjs/core/types/common'

type ExtractProps<T> =
  T extends React.FC<infer Props>
    ? Prettify<Omit<Props, 'children'>>
    : T extends React.Component<infer Props>
      ? Prettify<Omit<Props, 'children'>>
      : never

declare module '@adonisjs/inertia/types' {
  export interface InertiaPages {
    'account/change_password': ExtractProps<(typeof import('../../inertia/pages/account/change_password.tsx'))['default']>
    'account/complete_profile': ExtractProps<(typeof import('../../inertia/pages/account/complete_profile.tsx'))['default']>
    'agent/access': ExtractProps<(typeof import('../../inertia/pages/agent/access.tsx'))['default']>
    'agent/authorize': ExtractProps<(typeof import('../../inertia/pages/agent/authorize.tsx'))['default']>
    'auth/login': ExtractProps<(typeof import('../../inertia/pages/auth/login.tsx'))['default']>
    'auth/signup': ExtractProps<(typeof import('../../inertia/pages/auth/signup.tsx'))['default']>
    'banks/activities': ExtractProps<(typeof import('../../inertia/pages/banks/activities.tsx'))['default']>
    'banks/packs': ExtractProps<(typeof import('../../inertia/pages/banks/packs.tsx'))['default']>
    'banks/skills': ExtractProps<(typeof import('../../inertia/pages/banks/skills.tsx'))['default']>
    'classes/index': ExtractProps<(typeof import('../../inertia/pages/classes/index.tsx'))['default']>
    'classes/show': ExtractProps<(typeof import('../../inertia/pages/classes/show.tsx'))['default']>
    'curriculum/class': ExtractProps<(typeof import('../../inertia/pages/curriculum/class.tsx'))['default']>
    'curriculum/index': ExtractProps<(typeof import('../../inertia/pages/curriculum/index.tsx'))['default']>
    'curriculum/library': ExtractProps<(typeof import('../../inertia/pages/curriculum/library.tsx'))['default']>
    'curriculum/show': ExtractProps<(typeof import('../../inertia/pages/curriculum/show.tsx'))['default']>
    'curriculum/stage': ExtractProps<(typeof import('../../inertia/pages/curriculum/stage.tsx'))['default']>
    'docs': ExtractProps<(typeof import('../../inertia/pages/docs.tsx'))['default']>
    'enrolment/index': ExtractProps<(typeof import('../../inertia/pages/enrolment/index.tsx'))['default']>
    'errors/not_found': ExtractProps<(typeof import('../../inertia/pages/errors/not_found.tsx'))['default']>
    'errors/server_error': ExtractProps<(typeof import('../../inertia/pages/errors/server_error.tsx'))['default']>
    'finance/index': ExtractProps<(typeof import('../../inertia/pages/finance/index.tsx'))['default']>
    'home': ExtractProps<(typeof import('../../inertia/pages/home.tsx'))['default']>
    'invitations/create': ExtractProps<(typeof import('../../inertia/pages/invitations/create.tsx'))['default']>
    'landing': ExtractProps<(typeof import('../../inertia/pages/landing.tsx'))['default']>
    'learners/show': ExtractProps<(typeof import('../../inertia/pages/learners/show.tsx'))['default']>
    'lessons/index': ExtractProps<(typeof import('../../inertia/pages/lessons/index.tsx'))['default']>
    'members/index': ExtractProps<(typeof import('../../inertia/pages/members/index.tsx'))['default']>
    'plans/create': ExtractProps<(typeof import('../../inertia/pages/plans/create.tsx'))['default']>
    'plans/edit': ExtractProps<(typeof import('../../inertia/pages/plans/edit.tsx'))['default']>
    'plans/index': ExtractProps<(typeof import('../../inertia/pages/plans/index.tsx'))['default']>
    'programs/create': ExtractProps<(typeof import('../../inertia/pages/programs/create.tsx'))['default']>
    'programs/edit': ExtractProps<(typeof import('../../inertia/pages/programs/edit.tsx'))['default']>
    'programs/index': ExtractProps<(typeof import('../../inertia/pages/programs/index.tsx'))['default']>
    'release': ExtractProps<(typeof import('../../inertia/pages/release.tsx'))['default']>
    'schools/create': ExtractProps<(typeof import('../../inertia/pages/schools/create.tsx'))['default']>
    'settings/swim_years': ExtractProps<(typeof import('../../inertia/pages/settings/swim_years.tsx'))['default']>
    'signups/create': ExtractProps<(typeof import('../../inertia/pages/signups/create.tsx'))['default']>
    'signups/import': ExtractProps<(typeof import('../../inertia/pages/signups/import.tsx'))['default']>
    'signups/index': ExtractProps<(typeof import('../../inertia/pages/signups/index.tsx'))['default']>
  }
}
