/** Who ran a command, as the site stores it: the id counts, the name is to read. */
export function uploaderOf(interaction) {
  const { user, member } = interaction;
  return { id: String(user.id), name: member?.displayName || user.globalName || user.username };
}
