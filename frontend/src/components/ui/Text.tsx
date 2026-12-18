import { Text as RNText, type TextProps } from "react-native";

import { colors, typography, type TypeVariant } from "@/src/lib/theme";

type Props = TextProps & { variant?: TypeVariant; color?: string };

/** App text in one of the six type styles (default body). */
export default function Text({ variant = "body", color = colors.onSurface, style, ...rest }: Props) {
  return <RNText {...rest} style={[typography[variant], { color }, style]} />;
}
