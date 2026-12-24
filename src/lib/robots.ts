/** True if robots.txt lets every robot read this path. The longest rule that matches wins, and Allow wins a tie. */
export function allowedBy(robots: string, path: string): boolean {
  let open = false, naming = false, best = { length: -1, allow: true };
  for (const line of robots.split(/\r?\n/)) {
    const [, field, value] = line.replace(/#.*$/, "").match(/^\s*([a-z-]+)\s*:\s*(.*?)\s*$/i) ?? [];
    if (!field) continue;
    const name = field.toLowerCase();
    if (name === "user-agent") {
      open = value === "*" || (naming && open);
      naming = true;
      continue;
    }
    naming = false;
    if (!open || (name !== "allow" && name !== "disallow") || !value) continue;
    const rule = new RegExp(`^${value.replace(/[.+?^{}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\$(?!$)/g, "\\$")}`);
    if (rule.test(path) && (value.length > best.length || (value.length === best.length && name === "allow"))) best = { length: value.length, allow: name === "allow" };
  }
  return best.allow;
}
