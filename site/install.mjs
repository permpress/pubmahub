// The READMEs give npm's command. The site offers the same install for the other package managers.

// One line that installs named packages, such as `npm install a b`. Options are left alone: the
// managers spell some differently.
const NPM_INSTALL = /^npm install ([^-\s]\S*(?: [^-\s]\S*)*)$/;

/** Returns `[manager, command]` pairs for an `npm install <packages>` line, and nothing for other code. */
export function managerCommands(source) {
  const packageNames = NPM_INSTALL.exec(source)?.[1];
  if (!packageNames) {
    return undefined;
  }
  // style.css names each manager, in lower case, to show its command: add a rule there with a new one.
  return [
    ["npm", source],
    ["pnpm", `pnpm add ${packageNames}`],
    ["Bun", `bun add ${packageNames}`],
  ];
}
