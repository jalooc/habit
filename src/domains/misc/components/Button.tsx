import { Pressable, Text } from 'react-native'
import { StyleSheet } from 'react-native-unistyles'

type Props = {
  title: string,
  onPress: () => unknown,
  variant?: 'primary' | 'secondary' | 'ghost',
  disabled?: boolean,
}

const Button = ({ title, onPress, variant = 'primary', disabled }: Props) => (
  <Pressable
    style={({ pressed }) => [
      styles.button,
      variant === 'secondary' && styles.buttonSecondary,
      variant === 'ghost' && styles.buttonGhost,
      disabled && styles.disabled,
      pressed && styles.pressed,
    ]}
    onPress={onPress}
    disabled={disabled}
  >
    <Text
      style={[
        styles.text,
        variant === 'secondary' && styles.textSecondary,
        variant === 'ghost' && styles.textGhost,
      ]}
    >
      {title}
    </Text>
  </Pressable>
)

const styles = StyleSheet.create(theme => ({
  button: {
    backgroundColor: theme.colors.text,
    borderRadius: theme.radii.pill,
    paddingVertical: theme.spacing.md,
    paddingHorizontal: theme.spacing['2xl'],
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonSecondary: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1.5,
    borderColor: theme.colors.accentDim,
  },
  buttonGhost: {
    backgroundColor: 'transparent',
    borderWidth: 1.5,
    borderColor: theme.colors.accentDim,
  },
  disabled: {
    opacity: 0.5,
  },
  pressed: {
    opacity: 0.6,
  },
  text: {
    ...theme.typography.button,
    color: theme.colors.background,
  },
  textSecondary: {
    color: theme.colors.textSecondary,
  },
  textGhost: {
    color: theme.colors.textSecondary,
  },
}))

export default Button
