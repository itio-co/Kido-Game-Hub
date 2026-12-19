/**
 * Adapter interfaces for Corporate Connect (FEATURE-0005 §10, §13).
 * Decouples v1 hosted Cloudflare bindings from future self-host implementations
 * (internal SMTP relay, local DNS resolver, KMS/Vault/HSM, PostgreSQL/SQLite).
 */

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
  from?: string;
}

export interface EmailSendResult {
  ok: boolean;
  id?: string;
  error?: string;
}

export interface EmailTransport {
  send(message: EmailMessage): Promise<EmailSendResult>;
}

/** Cloudflare Email Service Worker binding shape (send_email). */
export interface CloudflareSendEmailBinding {
  send(message: {
    from: string;
    to: string | string[];
    subject: string;
    text?: string;
    html?: string;
  }): Promise<{ messageId?: string } | void>;
}

/**
 * Hosted v1 transport using Cloudflare Email Service binding.
 * Never logs recipient addresses or OTP contents.
 */
export class CloudflareEmailTransport implements EmailTransport {
  private readonly binding: CloudflareSendEmailBinding | undefined;
  private readonly defaultFrom: string;

  constructor(binding: CloudflareSendEmailBinding | undefined, defaultFrom = 'noreply@itio.space') {
    this.binding = binding;
    this.defaultFrom = defaultFrom;
  }

  async send(message: EmailMessage): Promise<EmailSendResult> {
    if (!this.binding || typeof this.binding.send !== 'function') {
      return { ok: false, error: 'email_transport_unconfigured' };
    }
    try {
      const res = await this.binding.send({
        from: message.from ?? this.defaultFrom,
        to: message.to,
        subject: message.subject,
        text: message.text,
        ...(message.html ? { html: message.html } : {}),
      });
      return { ok: true, id: (res && typeof res === 'object' && 'messageId' in res ? res.messageId : undefined) };
    } catch {
      return { ok: false, error: 'email_send_failed' };
    }
  }
}

/** In-memory transport for unit/HTTP integration tests. */
export class InMemoryEmailTransport implements EmailTransport {
  readonly sent: EmailMessage[] = [];
  async send(message: EmailMessage): Promise<EmailSendResult> {
    this.sent.push(message);
    return { ok: true, id: `mem-${this.sent.length}` };
  }
}

export interface DnsResolver {
  resolveTxt(hostname: string): Promise<string[]>;
}

/**
 * Default hosted DNS TXT resolver using Cloudflare DNS-over-HTTPS (JSON API).
 */
export class DohDnsResolver implements DnsResolver {
  private readonly endpoint: string;
  private readonly fetchImpl: typeof fetch;

  constructor(endpoint = 'https://cloudflare-dns.com/dns-query', fetchImpl: typeof fetch = fetch) {
    this.endpoint = endpoint;
    this.fetchImpl = fetchImpl;
  }

  async resolveTxt(hostname: string): Promise<string[]> {
    const clean = hostname.trim().toLowerCase().replace(/\.$/, '');
    if (!clean || !/^[a-z0-9._-]+$/.test(clean)) return [];
    const url = `${this.endpoint}?name=${encodeURIComponent(clean)}&type=TXT`;
    const res = await this.fetchImpl(url, {
      headers: { accept: 'application/dns-json' },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      Answer?: Array<{ type?: number; data?: string }>;
    };
    const answers = Array.isArray(data?.Answer) ? data.Answer : [];
    const out: string[] = [];
    for (const ans of answers) {
      if (ans.type !== 16 || typeof ans.data !== 'string') continue;
      // DoH TXT records may be quoted strings or concatenated quoted segments.
      const unquoted = ans.data
        .replace(/^"|"$/g, '')
        .replace(/"\s+"/g, '')
        .trim();
      if (unquoted) out.push(unquoted);
    }
    return out;
  }
}

/** Crypto-agile envelope for all encrypted PII and wrapped keys (FEATURE-0005 §10.2). */
export interface CryptoEnvelope {
  v: 1;
  alg: 'A256GCM';
  kv: number;
  iv: string;
  ct: string;
}

export interface CryptoAdapter {
  readonly alg: 'A256GCM';
  readonly blindIndexAlg: 'HMAC-SHA-256';
  generateSymmetricKeyBytes(): Uint8Array;
  wrapKey(kekBytes: Uint8Array, rawKey: Uint8Array, keyVersion: number, aad: string): Promise<CryptoEnvelope>;
  unwrapKey(kekBytes: Uint8Array, envelope: CryptoEnvelope, aad: string): Promise<Uint8Array>;
  encryptField(dekBytes: Uint8Array, plaintext: string, keyVersion: number, aad: string): Promise<CryptoEnvelope>;
  decryptField(dekBytes: Uint8Array, envelope: CryptoEnvelope, aad: string): Promise<string>;
  blindIndex(indexKeyBytes: Uint8Array, normalizedValue: string): Promise<string>;
  hmacHex(secretBytes: Uint8Array, value: string): Promise<string>;
}
