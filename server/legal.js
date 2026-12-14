const versionPattern = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/;

export function createLegalAcceptance(database, {agreementUrl, agreementVersion, privacyUrl, privacyVersion} = {}) {
  if (![agreementUrl, agreementVersion, privacyUrl, privacyVersion].some(value => value !== undefined)) return null;

  function document(url, version) {
    let address;
    try {address = new URL(url);} catch {}
    if (address?.protocol !== 'https:' || address.username || address.password ||
        typeof version !== 'string' || !versionPattern.test(version)) {
      throw new Error('Для соглашения и политики конфиденциальности укажите HTTPS-адреса и версии.');
    }
    return {url:address.href,version};
  }

  const documents = {agreement:document(agreementUrl,agreementVersion), privacy:document(privacyUrl,privacyVersion)};
  const versions = [agreementVersion,privacyVersion];
  return {
    documents,
    async accepted(player) {
      if (!player) return false;
      const {rows} = await database.query(`SELECT 1 FROM archive_legal_acceptances
        WHERE player_id = $1 AND agreement_version = $2 AND privacy_version = $3`,[player,...versions]);
      return rows.length > 0;
    },
    async accept(playerFor, submitted) {
      if (submitted?.agreementVersion !== agreementVersion || submitted?.privacyVersion !== privacyVersion) return false;
      return database.transaction(async connection => {
        const player = await playerFor(connection);
        await connection.query(`INSERT INTO archive_legal_acceptances (player_id, agreement_version, privacy_version)
          VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`,[player,...versions]);
        return player;
      });
    },
  };
}
