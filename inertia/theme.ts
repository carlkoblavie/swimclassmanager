import {
  Badge,
  Button,
  Card,
  Input,
  InputWrapper,
  NavLink,
  Paper,
  ThemeIcon,
  Title,
  createTheme,
} from '@mantine/core'

// Soft & friendly reskin.
// `aqua` stays the primary name (components reference color="aqua"), now a calm pool teal.
// Index 6 is the primary shade.
const aqua = [
  '#eaf6f8',
  '#dceff2',
  '#b7dee5',
  '#8cc8d3',
  '#5fafbe',
  '#3a93a4',
  '#1f6f7e',
  '#185e6b',
  '#134a55',
  '#0d3840',
] as const

// Warm greys replace Mantine's cool greys, so every gray.* background, border and
// "dimmed" text picks up the off-white, paper-like feel. gray.6 is the dimmed text colour.
const gray = [
  '#fbfaf7',
  '#f4f2ee',
  '#efece6',
  '#e7e3dc',
  '#d6d1c8',
  '#a9a59e',
  '#6b6863',
  '#55524d',
  '#45433f',
  '#2b2a28',
] as const

const fontFamily = "'Plus Jakarta Sans', system-ui, -apple-system, 'Segoe UI', sans-serif"

const softShadow = (lift: string) => `0 1px 2px rgba(43, 42, 40, 0.05), ${lift}`

export const theme = createTheme({
  colors: { aqua, gray },
  primaryColor: 'aqua',
  primaryShade: 6,
  black: '#2b2a28',
  fontFamily,
  defaultRadius: 'md',
  radius: {
    xs: '6px',
    sm: '10px',
    md: '14px',
    lg: '20px',
    xl: '28px',
  },
  shadows: {
    xs: '0 1px 2px rgba(43, 42, 40, 0.05)',
    sm: softShadow('0 4px 14px rgba(43, 42, 40, 0.05)'),
    md: softShadow('0 8px 24px rgba(43, 42, 40, 0.06)'),
    lg: softShadow('0 14px 36px rgba(43, 42, 40, 0.08)'),
    xl: softShadow('0 20px 50px rgba(43, 42, 40, 0.10)'),
  },
  headings: {
    fontFamily,
    fontWeight: '800',
  },
  components: {
    Card: Card.extend({
      defaultProps: {
        withBorder: false,
        radius: 'lg',
        shadow: 'md',
        padding: 'lg',
      },
    }),
    Paper: Paper.extend({
      defaultProps: {
        radius: 'lg',
      },
    }),
    Button: Button.extend({
      defaultProps: {
        radius: 'xl',
      },
      styles: {
        root: { fontWeight: 700 },
      },
    }),
    Badge: Badge.extend({
      defaultProps: {
        radius: 'xl',
        variant: 'light',
      },
      styles: {
        root: { textTransform: 'none', fontWeight: 700, letterSpacing: 0 },
      },
    }),
    ThemeIcon: ThemeIcon.extend({
      defaultProps: {
        radius: 'md',
        variant: 'light',
      },
    }),
    Input: Input.extend({
      defaultProps: {
        radius: 'md',
      },
      styles: {
        input: { backgroundColor: 'var(--mantine-color-gray-0)' },
      },
    }),
    InputWrapper: InputWrapper.extend({
      styles: {
        label: { fontWeight: 700, marginBottom: 4 },
      },
    }),
    NavLink: NavLink.extend({
      styles: {
        root: { borderRadius: 'var(--mantine-radius-sm)' },
      },
    }),
    Title: Title.extend({
      styles: {
        root: { letterSpacing: '-0.02em' },
      },
    }),
  },
})
