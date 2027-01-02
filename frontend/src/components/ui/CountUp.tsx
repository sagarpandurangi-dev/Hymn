import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "react-native-reanimated";

import Text from "./Text";
import { type TypeVariant } from "@/src/lib/theme";

/** Scales every number inside an already-formatted label: "₹12,450", "3h 20m", "₹1.84 L". */
function scaleLabel(label: string, t: number) {
  return label.replace(/\d[\d,]*(\.\d+)?/g, (m) => {
    const decimals = m.includes(".") ? m.split(".")[1].length : 0;
    const grouped = m.includes(",");
    const n = Number(m.replace(/,/g, "")) * t;
    let s = n.toFixed(decimals);
    if (grouped) {
      const [i, f] = s.split(".");
      const last3 = i.slice(-3);
      const rest = i.slice(0, -3);
      // Keep the label's own grouping style (Indian if it has 2-digit groups).
      const indian = /\d,\d\d,\d{3}/.test(m) || (m.split(",").length === 2 && m.split(",")[0].length <= 2 && m.replace(/,/g, "").length > 5);
      const head = rest ? (indian ? rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",") : rest.replace(/\B(?=(\d{3})+(?!\d))/g, ",")) + "," : "";
      s = head + last3 + (f ? `.${f}` : "");
    }
    return s;
  });
}

type Props = React.ComponentProps<typeof Text> & { value: string; variant?: TypeVariant; duration?: number };

/** A display/title number that counts up over 600 ms on first show (skipped with reduce motion). */
export default function CountUp({ value, duration = 600, ...rest }: Props) {
  const reduce = useReducedMotion();
  const [t, setT] = useState(reduce ? 1 : 0);
  const shown = useRef(false);
  useEffect(() => {
    if (reduce || shown.current) { setT(1); return; }
    shown.current = true;
    const start = Date.now();
    let raf = 0;
    const step = () => {
      const k = Math.min(1, (Date.now() - start) / duration);
      setT(1 - Math.pow(1 - k, 3));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [reduce, duration, value]);
  return <Text {...rest}>{t >= 1 ? value : scaleLabel(value, t)}</Text>;
}
