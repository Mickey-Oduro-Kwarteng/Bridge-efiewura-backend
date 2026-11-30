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
    password: 'tR5$gB9^mQ2&zW7k',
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
]
