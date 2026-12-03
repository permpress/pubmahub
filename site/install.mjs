// The READMEs give npm's command. The site offers the same install for the other package managers.

// One line that installs named packages. Options are left alone: the managers spell some differently.
const NPM_INSTALL = /^npm install ((?:[^-\s]\S*)(?: [^-\s]\S*)*)$/;

/** Returns `[manager, command]` pairs for an `npm install <packages>` line, and nothing for other code. */
export function managerCommands(source) {
  const packages = NPM_INSTALL.exec(source)?.[1];
  if (!packages) {
    return undefined;
  }
  return [
    ["npm", source],
    ["pnpm", `pnpm add ${packages}`],
    ["Bun", `bun add ${packages}`],
  ];
}
