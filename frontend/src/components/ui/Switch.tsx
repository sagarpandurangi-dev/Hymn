import { Switch as RNSwitch, type SwitchProps } from "react-native";

import { tapHaptic } from "./haptics";
import { colors } from "@/src/lib/theme";

/** Switch with a light tap feel and the app's colours. */
export default function Switch({ onValueChange, trackColor, ...rest }: SwitchProps) {
  return (
    <RNSwitch
      {...rest}
      trackColor={trackColor ?? { false: colors.borderStrong, true: colors.success }}
      onValueChange={(v) => {
        tapHaptic();
        onValueChange?.(v);
      }}
    />
  );
}
