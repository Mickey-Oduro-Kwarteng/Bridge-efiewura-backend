/** The mock's sample people and vault items (see seed.ts). */
import type { VaultItemData } from '@/crypto/vault-item'

export const SEED_ACCOUNTS = [
  {
    email: 'ama.owusu@thebridge.com',
    password: 'Kente-Lantern-Harbour-42',
    name: 'Ama Owusu',
    role: 'staff',
  },
  {
    email: 'kofi.mensah@thebridge.com',
    password: 'Baobab-Copper-Rainfall-17',
    name: 'Kofi Mensah',
    role: 'admin',
  },
] as const

/**
 * Each sample account's vault. Chosen so every screen state shows up: brand logos, company
 * systems (Bridge mark), a weak password (Mailchimp), one reused twice (Wi-Fi + SMS Blue), no website.
 */
export const SAMPLE_ITEMS: VaultItemData[] = [
  {
    site: 'Payroll (Sage)',
    url: 'https://payroll.thebridge.com',
    username: 'ama.owusu',
    password: 'v7#Qp2!mZ9xL$t4R',
    notes: 'Monthly run is on the 25th.',
  },
  {
    site: 'AWS console',
    url: 'https://thebridge.signin.aws.amazon.com/console',
    username: 'ama.owusu@thebridge.com',
    password: 'Hk8&wN3@cY6!pE1s',
    notes: 'MFA on the office phone.',
  },
  {
    site: 'Mailchimp',
    url: 'https://login.mailchimp.com',
    username: 'marketing@thebridge.com',
    password: 'mailchimp2024',
    notes: '',
  },
  {
    site: 'Figma',
    url: 'https://www.figma.com',
    username: 'ama.owusu@thebridge.com',
    password: 'Lp3!xV8#nD6@qS2j',
    notes: 'Design team workspace.',
  },
  {
    site: 'Office Wi-Fi',
    url: '',
    username: 'BRIDGE-STAFF',
    password: 'Accra-Harbour-Wave-55',
    notes: 'Guest network is BRIDGE-GUEST.',
  },
  {
    site: 'GitHub',
    url: 'https://github.com',
    username: 'ama-owusu',
    password: 'gH7$kP2!wQ9@zR4n',
    notes: 'Recovery codes are in the safe.',
  },
  {
    site: 'BluePOS merchant admin',
    url: 'https://admin.bluepos.internal',
    username: 'ops@thebridge.com',
    password: 'Rv4#tL9!qZ2@mK7w',
    notes: 'Shared with the payments ops team.',
  },
  {
    site: 'SMS Blue gateway',
    url: 'https://smsblue.internal',
    username: 'api-ops',
    password: 'Accra-Harbour-Wave-55',
    notes: '',
  },
]

/** Already in the trash: [item, days since it was deleted]. */
export const TRASHED_ITEMS: [VaultItemData, number][] = [
  [
    {
      site: 'Dropbox',
      url: 'https://www.dropbox.com',
      username: 'ama.owusu@thebridge.com',
      password: 'Zt6!cR1#vN8@bW3e',
      notes: '',
    },
    4,
  ],
  [
    {
      site: 'Trello',
      url: 'https://trello.com',
      username: 'ama.owusu@thebridge.com',
      password: 'Jm2@xT7!pK4#sV9d',
      notes: '',
    },
    26,
  ],
]
