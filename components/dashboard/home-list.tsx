import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import styles from "./home.module.css";

type HomeListProps = {
  children: ReactNode[];
  label: string;
  limit?: number;
  className?: string;
  as?: "ul" | "div";
};

/** Keep the first few records visible without losing inline actions on the rest. */
export function HomeList({ children, label, className, limit = 4, as: List = "div" }: HomeListProps) {
  return <>
    <List className={className}>{children.slice(0, limit)}</List>
    {children.length > limit && <details className={styles.more}>
      <summary>{children.length - limit} more {label}<ChevronDown size={16} aria-hidden="true" /></summary>
      <List className={className}>{children.slice(limit)}</List>
    </details>}
  </>;
}
