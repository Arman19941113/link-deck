import { parse as parseDomain } from 'tldts'
import { parseHttpUrl } from './link-url'

/** Extracts subdomain and registrable domain labels used to match built-in brand icons. */
export function getLinkDomainKeywords(value: string): string[] {
  const hostname = parseHttpUrl(value)?.hostname

  if (!hostname) {
    return []
  }

  const { domainWithoutSuffix, subdomain } = parseDomain(hostname)

  if (!domainWithoutSuffix) {
    return []
  }

  const subdomainKeywords = subdomain?.split('.').filter(keyword => keyword && keyword !== 'www') ?? []

  return [...new Set([...subdomainKeywords, domainWithoutSuffix])]
}
