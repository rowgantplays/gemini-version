/**
 * Large Fictional Indian-Style NPC Name Generator (Stable per Entity ID)
 *
 * Guarantees every active NPC keeps a consistent, realistic fictional name
 * while present in the world without spawning hundreds of simultaneous labels.
 */

const FIRST_NAMES = [
  'Raju', 'Kiran', 'Arjun', 'Manju', 'Vikram', 'Suresh', 'Kavya', 'Ananya',
  'Karthik', 'Priya', 'Deepak', 'Meera', 'Rohan', 'Sneha', 'Naveen', 'Divya',
  'Santosh', 'Lakshmi', 'Harish', 'Pooja', 'Mahesh', 'Bhavana', 'Ramesh', 'Swathi',
  'Ganesh', 'Shruthi', 'Prakash', 'Nandini', 'Nikhil', 'Aishwarya', 'Vikas', 'Chitra',
  'Ajay', 'Radha', 'Sandeep', 'Rekha', 'Girish', 'Archana', 'Raghu', 'Vidya',
  'Dinesh', 'Keerthi', 'Yogesh', 'Ranjitha', 'Sharath', 'Pallavi', 'Chethan', 'Nethra',
  'Darshan', 'Sahana', 'Abhishek', 'Tanvi', 'Varun', 'Asha', 'Tejas', 'Shilpa',
  'Umesh', 'Smitha', 'Vinay', 'Ramya', 'Siddharth', 'Roshni', 'Pavan', 'Geetha',
  'Sunil', 'Madhavi', 'Ashok', 'Veena', 'Mohan', 'Jyothi', 'Kishore', 'Usha',
  'Murali', 'Suma', 'Ravikumar', 'Hemalatha', 'Shankar', 'Anitha', 'Basava', 'Kalyani',
  'Venkatesh', 'Bindu', 'Surya', 'Sowmya', 'Adarsh', 'Tejaswini', 'Imran', 'Zoya',
  'Farhan', 'Ayesha', 'Sameer', 'Nisha', 'Daniel', 'Maria', 'Joseph', 'Grace',
  'Gautam', 'Harini', 'Akash', 'Shreya', 'Tarun', 'Pavithra', 'Vivek', 'Lavanya',
]

const SURNAMES = [
  'Rao', 'Nair', 'Gowda', 'Shetty', 'Kumar', 'Murthy', 'Kulkarni', 'Reddy',
  'Patil', 'Bhat', 'Hegde', 'Joshi', 'Kamath', 'Naidu', 'Desai', 'Menon',
  'Iyer', 'Verma', 'Sharma', 'Gupta', 'Pillai', 'Prasad', 'Shastri', 'Jain',
  'Singh', 'Khan', 'Fernandes', 'Dsouza', 'Mathew', 'Rajan', 'Acharya', 'Shenoy',
]

const OFFICER_RANKS = ['SI', 'ASI', 'Const.', 'HC']

function hashString(input: string): number {
  let h = 2166136261
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

const _cache = new Map<string, string>()

/**
 * Returns a stable fictional Indian-style name for any entity ID or seed.
 */
export function getStableNpcName(id: string, includeSurname = false): string {
  const key = includeSurname ? `${id}|s` : id
  const hit = _cache.get(key)
  if (hit) return hit

  const h = hashString(id)
  const first = FIRST_NAMES[h % FIRST_NAMES.length]
  const name = includeSurname
    ? `${first} ${SURNAMES[(h >>> 7) % SURNAMES.length]}`
    : first

  if (_cache.size > 1200) _cache.clear()
  _cache.set(key, name)
  return name
}

/** Returns a stable fictional name + rank for a police officer entity ID. */
export function getStableOfficerName(id: string): string {
  const key = `off|${id}`
  const hit = _cache.get(key)
  if (hit) return hit

  const h = hashString(key)
  const rank = OFFICER_RANKS[h % OFFICER_RANKS.length]
  const first = FIRST_NAMES[(h >>> 3) % FIRST_NAMES.length]
  const last = SURNAMES[(h >>> 10) % SURNAMES.length]
  const full = `${rank} ${first} ${last}`

  if (_cache.size > 1200) _cache.clear()
  _cache.set(key, full)
  return full
}

export function getNpcNamePoolSize(): number {
  return FIRST_NAMES.length
}
