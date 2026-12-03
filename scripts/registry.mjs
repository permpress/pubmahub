/** The versions npm lists for a package, or null when npm does not know the name. */
export async function versionsOf(name) {
  const response = await fetch(`https://registry.npmjs.org/${name.replace("/", "%2f")}`, { cache: "no-store" });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`npm answered ${response.status} for ${name}`);
  return Object.keys((await response.json()).versions ?? {});
}

/** The packages of this repository that `manifest` needs. */
export function workspaceDependencies({ dependencies = {} }) {
  return Object.keys(dependencies).filter((name) => dependencies[name].startsWith("workspace:"));
}
