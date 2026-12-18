import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';

/** Worker secrets from the Cloudflare Access application in front of the dashboard. Nothing gets in while either is missing. */
export type AccessSecrets = { ACCESS_TEAM_DOMAIN?: string; ACCESS_AUD?: string };

const teams = new Map<string, JWTVerifyGetKey>();

/** Whether Cloudflare Access let this request through: an assertion it signed for this application, still current. */
export async function passedAccess(request: Request, secrets: AccessSecrets, keys?: JWTVerifyGetKey): Promise<boolean> {
  const token = request.headers.get('cf-access-jwt-assertion');
  const team = secrets.ACCESS_TEAM_DOMAIN?.replace(/^https:\/\//, '').replace(/\/+$/, '');
  const audience = secrets.ACCESS_AUD;
  if (!token || !team || !audience) return false;
  const issuer = `https://${team}`;
  try {
    await jwtVerify(token, keys ?? teamKeys(issuer), { issuer, audience, algorithms: ['RS256'] });
    return true;
  } catch {
    return false;
  }
}

function teamKeys(issuer: string): JWTVerifyGetKey {
  let keys = teams.get(issuer);
  if (!keys) {
    keys = createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`));
    teams.set(issuer, keys);
  }
  return keys;
}
