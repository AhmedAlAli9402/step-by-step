import { Feather } from "@expo/vector-icons";
import React from "react";

export type IconName = React.ComponentProps<typeof Feather>["name"];

export function Icon({ name, size = 20, color }: { name: IconName; size?: number; color: string }) {
  return <Feather name={name} size={size} color={color} />;
}
