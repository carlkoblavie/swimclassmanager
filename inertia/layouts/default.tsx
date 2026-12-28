import { type Data } from '@generated/data'
import { toast, Toaster } from 'sonner'
import { router, usePage } from '@inertiajs/react'
import { useDisclosure, useMediaQuery } from '@mantine/hooks'
import {
  type ComponentProps,
  type ReactElement,
  type ReactNode,
  createContext,
  useContext,
  useEffect,
  useState,
} from 'react'
import { Form, Link } from '@adonisjs/inertia/react'
import { Guard } from '~/utils/permissions'
import { urlFor } from '~/client'
import {
  AppShell,
  Avatar,
  Badge,
  Box,
  Burger,
  Button,
  Container,
  Divider,
  Group,
  NativeSelect,
  NavLink,
  Stack,
  Text,
  ThemeIcon,
  Tooltip,
  ActionIcon,
} from '@mantine/core'
import {
  IconBook,
  IconClipboardList,
  IconCreditCard,
  IconCalendarEvent,
  IconCalendarTime,
  IconLayoutSidebarLeftCollapse,
  IconLayoutSidebarLeftExpand,
  IconListDetails,
  IconKey,
  IconLayoutDashboard,
  IconLogout,
  IconPackage,
  IconRipple,
  IconRoute,
  IconSchool,
  IconSettings,
  IconStack2,
  IconTag,
  IconTargetArrow,
  IconUser,
  IconUsersGroup,
} from '@tabler/icons-react'

const NAVBAR_COLLAPSED_KEY = 'marlin.navbarCollapsed'
const NAVBAR_WIDTH = 260
const NAVBAR_RAIL_WIDTH = 72
const MenuNavigation = createContext<() => void>(() => {})

// Inertia renders on the client only (SSR is off), so reading storage in the initialiser
// gives the right first paint with no flash.
function useNavbarCollapsed() {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return window.localStorage.getItem(NAVBAR_COLLAPSED_KEY) === 'true'
    } catch {
      return false
    }
  })

  function changeCollapsed(next: boolean) {
    setCollapsed(next)
    try {
      window.localStorage.setItem(NAVBAR_COLLAPSED_KEY, String(next))
    } catch {
      // Storage can be unavailable (private mode); the toggle still works for this page.
    }
  }

  return [collapsed, changeCollapsed] as const
}

function Brand({ compactOnMobile = false }: { compactOnMobile?: boolean }) {
  return (
    <Link route="home" aria-label="Home" style={{ textDecoration: 'none' }}>
      <Group gap="sm" wrap="nowrap">
        <ThemeIcon size="lg" radius="md">
          <IconRipple size={22} stroke={1.8} />
        </ThemeIcon>
        <Box visibleFrom={compactOnMobile ? 'xs' : undefined}>
          <Text fw={800} fz="md" c="var(--mantine-color-text)" lh={1.2}>
            Swim Class Manager
          </Text>
          <Text fz={10} tt="uppercase" c="dimmed" fw={600} lh={1.2} style={{ letterSpacing: 1 }}>
            Management
          </Text>
        </Box>
      </Group>
    </Link>
  )
}

function UserMenu({ initials }: { initials: string }) {
  return (
    <Group gap="sm">
      <Avatar radius="xl" size="sm" color="aqua">
        {initials}
      </Avatar>
      <Form route="sessions.destroy">
        <Button type="submit" variant="subtle" color="gray" size="sm">
          Logout
        </Button>
      </Form>
    </Group>
  )
}

function SidebarLink({
  route,
  label,
  icon,
  active,
  rail,
}: {
  route: ComponentProps<typeof Link>['route']
  label: string
  icon: ReactNode
  active: boolean
  rail: boolean
}) {
  const onNavigate = useContext(MenuNavigation)
  return (
    <Tooltip
      label={label}
      position="right"
      withArrow
      disabled={!rail}
      events={{ hover: true, focus: true, touch: false }}
    >
      <NavLink
        component={Link}
        route={route}
        onSuccess={onNavigate}
        label={label}
        aria-label={label}
        leftSection={icon}
        active={active}
        style={{ borderRadius: 'var(--mantine-radius-md)' }}
      />
    </Tooltip>
  )
}

/** Emails the member a link to change their password: changing it goes through their inbox. */
function ChangePasswordLink({ rail }: { rail: boolean }) {
  const [sending, setSending] = useState(false)
  return (
    <Tooltip label="Change password" position="right" withArrow disabled={!rail}>
      <NavLink
        component="button"
        type="button"
        label="Change password"
        aria-label="Change password"
        leftSection={<IconKey size={18} stroke={1.6} />}
        disabled={sending}
        onClick={() =>
          router.post(
            urlFor('account_passwords.request'),
            {},
            {
              preserveScroll: true,
              onStart: () => setSending(true),
              onFinish: () => setSending(false),
            }
          )
        }
        style={{ borderRadius: 'var(--mantine-radius-md)' }}
      />
    </Tooltip>
  )
}

// The sidebar school switcher is hidden for now (2026-11-27). Flip to bring it back.
const SHOW_SCHOOL_SWITCHER = false

function SidebarSection({ label, rail }: { label: string; rail: boolean }) {
  if (rail) {
    return <Divider my="xs" />
  }
  return (
    <Text size="xs" c="dimmed" fw={600} mt="md" mb={4} px="sm">
      {label}
    </Text>
  )
}

function DisabledSidebarLink({
  label,
  icon,
  rail,
}: {
  label: string
  icon: ReactNode
  rail: boolean
}) {
  return (
    <Tooltip label={label} position="right" withArrow disabled={!rail}>
      {/* A disabled element fires no hover events, so the tooltip hangs off this wrapper. */}
      <div>
        <NavLink
          label={label}
          leftSection={icon}
          disabled
          aria-label={label}
          style={{ borderRadius: 'var(--mantine-radius-md)' }}
        />
      </div>
    </Tooltip>
  )
}

function useFlashToasts(children: ReactElement<Data.SharedProps>) {
  const { url } = usePage()

  useEffect(() => {
    toast.dismiss()
  }, [url])

  useEffect(() => {
    if (children.props.flash.error) {
      toast.error(children.props.flash.error)
    }
    if (children.props.flash.success) {
      toast.success(children.props.flash.success)
    }
  })
}

export default function Layout({ children }: { children: ReactElement<Data.SharedProps> }) {
  const [opened, { toggle, close }] = useDisclosure()
  const { url } = usePage()
  const [collapsed, changeCollapsed] = useNavbarCollapsed()
  // The rail only exists on desktop; the mobile drawer always shows the full menu.
  const isDesktop = useMediaQuery('(min-width: 48em)', undefined, {
    getInitialValueInEffect: false,
  })
  // A phone held sideways is wide enough for the sidebar but too short for it: it gets the rail.
  const isShortScreen = useMediaQuery('(min-width: 48em) and (max-height: 31.25em)', undefined, {
    getInitialValueInEffect: false,
  })
  const rail = Boolean(isDesktop) && (collapsed || Boolean(isShortScreen))
  useFlashToasts(children)

  const { user, activeSchool, availableSchools, activeRole } = children.props

  // Signed into a school → full app shell with a sidebar.
  if (activeSchool) {
    return (
      <AppShell
        header={{ height: 60 }}
        navbar={{
          width: rail ? NAVBAR_RAIL_WIDTH : NAVBAR_WIDTH,
          breakpoint: 'sm',
          collapsed: { mobile: !opened },
        }}
        padding="lg"
      >
        <AppShell.Header bg="gray.0" withBorder={false}>
          <Group h="100%" px="md" justify="space-between">
            <Group gap="sm">
              <Burger opened={opened} onClick={toggle} hiddenFrom="sm" size="sm" />
              <Tooltip label={collapsed ? 'Expand menu' : 'Collapse menu'}>
                <ActionIcon
                  display={isShortScreen ? 'none' : undefined}
                  visibleFrom="sm"
                  variant="subtle"
                  color="gray"
                  onClick={() => changeCollapsed(!collapsed)}
                  aria-label={collapsed ? 'Expand menu' : 'Collapse menu'}
                  aria-expanded={!collapsed}
                  aria-controls="app-navbar"
                >
                  {collapsed ? (
                    <IconLayoutSidebarLeftExpand size={20} stroke={1.6} />
                  ) : (
                    <IconLayoutSidebarLeftCollapse size={20} stroke={1.6} />
                  )}
                </ActionIcon>
              </Tooltip>
              <Brand compactOnMobile />
            </Group>
            {user && <UserMenu initials={user.initials} />}
          </Group>
        </AppShell.Header>

        <MenuNavigation
          value={() => {
            close()
            if (isDesktop) changeCollapsed(true)
          }}
        >
          <AppShell.Navbar
            p={rail ? 'xs' : 'md'}
            bg="gray.1"
            withBorder={false}
            className="app-navbar"
            id="app-navbar"
            data-rail={rail || undefined}
          >
            <Stack h="100%" justify="space-between" gap="md">
              <Stack gap={4}>
                {!rail && (
                  <Box
                    bg="white"
                    p="sm"
                    mb="sm"
                    style={{
                      borderRadius: 'var(--mantine-radius-md)',
                      boxShadow: 'var(--mantine-shadow-sm)',
                    }}
                  >
                    <Text size="sm" fw={800}>
                      {activeSchool.name}
                    </Text>
                    <Badge mt="xs" variant="light" color="gray" radius="xl">
                      Starter
                    </Badge>
                  </Box>
                )}
                {SHOW_SCHOOL_SWITCHER && availableSchools.length > 1 && (
                  <Form route="active_schools.update">
                    {({ processing }) => (
                      <Group gap="xs" align="end" mb="sm">
                        <NativeSelect
                          flex={1}
                          size="xs"
                          label="Switch school"
                          name="schoolId"
                          defaultValue={String(activeSchool.id)}
                          data={availableSchools.map((school) => ({
                            value: String(school.id),
                            label: school.name,
                          }))}
                        />
                        <Button type="submit" size="xs" variant="light" loading={processing}>
                          Switch
                        </Button>
                      </Group>
                    )}
                  </Form>
                )}

                <SidebarSection label="School" rail={rail} />
                <SidebarLink
                  rail={rail}
                  route="home"
                  label="Dashboard"
                  icon={<IconLayoutDashboard size={18} stroke={1.6} />}
                  active={url === '/dashboard'}
                />
                <Guard for={['program.manage', 'lesson.generate']}>
                  <SidebarLink
                    rail={rail}
                    route="programs.index"
                    label="Programs"
                    icon={<IconStack2 size={18} stroke={1.6} />}
                    active={url.startsWith('/programs')}
                  />
                </Guard>
                <Guard for="class.view">
                  <SidebarLink
                    rail={rail}
                    route="swimming_classes.index"
                    label="Classes"
                    icon={<IconCalendarEvent size={18} stroke={1.6} />}
                    active={url.startsWith('/classes')}
                  />
                </Guard>
                <Guard for="class.view">
                  <SidebarLink
                    rail={rail}
                    route="lessons.index"
                    label="Lessons"
                    icon={<IconCalendarTime size={18} stroke={1.6} />}
                    active={url.startsWith('/lessons')}
                  />
                </Guard>
                <Guard for="enrolment.view">
                  <SidebarLink
                    rail={rail}
                    route="enrolment.index"
                    label="Enrolment"
                    icon={<IconUsersGroup size={18} stroke={1.6} />}
                    active={url.startsWith('/enrolment')}
                  />
                </Guard>
                <Guard for="signup.view">
                  <SidebarLink
                    rail={rail}
                    route="signups.index"
                    label="Sign-ups"
                    icon={<IconClipboardList size={18} stroke={1.6} />}
                    active={url.startsWith('/signups')}
                  />
                </Guard>

                <SidebarSection label="Skills" rail={rail} />
                <Guard for="program.manage">
                  <SidebarLink
                    rail={rail}
                    route="skill_bank.index"
                    label="Skills"
                    icon={<IconTargetArrow size={18} stroke={1.6} />}
                    active={url.startsWith('/skill-bank')}
                  />
                </Guard>
                <Guard for="program.manage">
                  <SidebarLink
                    rail={rail}
                    route="activity_bank.index"
                    label="Activities"
                    icon={<IconListDetails size={18} stroke={1.6} />}
                    active={url.startsWith('/activity-bank')}
                  />
                </Guard>

                <SidebarSection label="Accounts" rail={rail} />
                <Guard for="curriculum.manage">
                  <SidebarLink
                    rail={rail}
                    route="curricula.index"
                    label="Curriculum"
                    icon={<IconRoute size={18} stroke={1.6} />}
                    active={url.startsWith('/curriculum')}
                  />
                </Guard>
                <Guard for="invitation.create">
                  <SidebarLink
                    rail={rail}
                    route="members.index"
                    label="Members"
                    icon={<IconUser size={18} stroke={1.6} />}
                    active={url.startsWith('/members')}
                  />
                </Guard>

                <Guard for="program.manage">
                  <SidebarLink
                    rail={rail}
                    route="bank_packs.index"
                    label="Bank packs"
                    icon={<IconPackage size={18} stroke={1.6} />}
                    active={url.startsWith('/bank-packs')}
                  />
                </Guard>
                <Guard for="program.manage">
                  <SidebarLink
                    rail={rail}
                    route="plans.index"
                    label="Plans"
                    icon={<IconTag size={18} stroke={1.6} />}
                    active={url.startsWith('/plans')}
                  />
                </Guard>
                <DisabledSidebarLink
                  rail={rail}
                  label="Billing"
                  icon={<IconCreditCard size={18} stroke={1.6} />}
                />
                <Guard for="settings.manage">
                  <SidebarLink
                    rail={rail}
                    route="swim_years.index"
                    label="Settings"
                    icon={<IconSettings size={18} stroke={1.6} />}
                    active={url.startsWith('/settings')}
                  />
                </Guard>
                <ChangePasswordLink rail={rail} />
                <SidebarLink
                  rail={rail}
                  route="docs.index"
                  label="Guides"
                  icon={<IconBook size={18} stroke={1.6} />}
                  active={url.startsWith('/docs')}
                />
              </Stack>

              <Stack gap={4}>
                <Divider />
                <Group
                  gap="sm"
                  wrap={rail ? 'wrap' : 'nowrap'}
                  justify={rail ? 'center' : undefined}
                  py="xs"
                >
                  <Tooltip
                    label={user?.fullName ?? user?.email}
                    position="right"
                    withArrow
                    disabled={!rail}
                  >
                    <Avatar radius="xl" size="md" color="aqua">
                      {user?.initials}
                    </Avatar>
                  </Tooltip>
                  {!rail && (
                    <Box style={{ flex: 1, minWidth: 0 }}>
                      <Text size="sm" fw={800} truncate>
                        {user?.fullName ?? user?.email}
                      </Text>
                      <Text size="xs" c="dimmed">
                        {activeRole ?? 'Member'}
                      </Text>
                    </Box>
                  )}
                  <Form route="sessions.destroy">
                    <Button
                      type="submit"
                      variant="subtle"
                      color="gray"
                      size="compact-sm"
                      px={6}
                      aria-label="Logout"
                    >
                      <IconLogout size={18} stroke={1.6} />
                    </Button>
                  </Form>
                </Group>
                <Guard for="settings.manage">
                  <SidebarLink
                    rail={rail}
                    route="schools.create"
                    label="Create a school"
                    icon={<IconSchool size={18} stroke={1.6} />}
                    active={url.startsWith('/schools')}
                  />
                </Guard>
              </Stack>
            </Stack>
          </AppShell.Navbar>
        </MenuNavigation>

        <AppShell.Main bg="gray.0">{children}</AppShell.Main>

        <Toaster position="top-center" richColors />
      </AppShell>
    )
  }

  // Public / onboarding pages (login, register, errors, profile setup) → clean, no sidebar.
  return (
    <AppShell header={{ height: 60 }} padding="lg">
      <AppShell.Header bg="gray.0" withBorder={false}>
        <Container size="lg" h="100%">
          <Group h="100%" justify="space-between">
            <Brand />
            {user ? (
              <UserMenu initials={user.initials} />
            ) : (
              <Button component={Link} route="sign_in_links.create" variant="subtle" size="sm">
                Login
              </Button>
            )}
          </Group>
        </Container>
      </AppShell.Header>

      <AppShell.Main bg="gray.0">{children}</AppShell.Main>

      <Toaster position="top-center" richColors />
    </AppShell>
  )
}
