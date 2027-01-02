import { useEffect, useState } from "react";
import { router } from "expo-router";

import Sheet from "@/src/components/ui/Sheet";
import Text from "@/src/components/ui/Text";
import Button from "@/src/components/ui/Button";
import { subscribePremium } from "@/src/lib/premium";
import { colors } from "@/src/lib/theme";

/** Shows the server's Premium message with a "See Premium" button. Mounted once in the root layout. */
export default function PremiumHost() {
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => subscribePremium(setMessage), []);
  return (
    <Sheet visible={!!message} onClose={() => setMessage(null)} testID="premium-prompt" backdropTestID="premium-prompt-backdrop">
      <Text variant="heading">A Premium feature</Text>
      <Text color={colors.onSurfaceSecondary} testID="premium-prompt-message">{message}</Text>
      <Button title="See Premium" onPress={() => { setMessage(null); router.push("/premium" as any); }} testID="premium-prompt-see" />
      <Button title="Not now" variant="secondary" onPress={() => setMessage(null)} testID="premium-prompt-dismiss" />
    </Sheet>
  );
}
