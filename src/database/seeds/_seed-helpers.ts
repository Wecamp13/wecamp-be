import { createHash } from 'node:crypto';
import { DataSource, IsNull } from 'typeorm';

import { RoleEntity } from '../../modules/roles/entities/role.entity.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import { UserEntity } from '../../modules/users/entities/user.entity.js';
import { ClinicEntity } from '../../modules/clinics/entities/clinic.entity.js';
import { ClinicAdminEntity } from '../../modules/clinics/entities/clinic-admin.entity.js';
import { ClinicServiceEntity } from '../../modules/clinic-services/entities/clinic-service.entity.js';
import { PetEntity } from '../../modules/pets/entities/pet.entity.js';
import { hashPassword } from '../../common/utils/password.util.js';

export const SEED_NAMESPACE = '11111111-1111-1111-1111-111111111111';

export const CLINIC_SEED_IDS = {
  SUNRISE: 'f3a8c1d2-6e47-4b91-9c05-8d2e7a4b6f10',
  RIVERSIDE: '2d9e5b70-1c84-4a63-b7f2-6e0a9c3d5814',
  A: '10000000-0000-4000-8000-000000000001',
  B: '10000000-0000-4000-8000-000000000002',
  C: '10000000-0000-4000-8000-000000000003',
} as const;

export const PET_SEED_IDS = {
  MILO: 'ae44acdb-3f7c-4ad9-975e-2dcd2d9d30cf',
  LUNA: '88de8ff0-7bee-4e0c-a38d-534a163ea652',
} as const;

export function isDemoEnabled(): boolean {
  return process.env.SEED_DEMO_ENABLED === 'true';
}

export function demoPassword(): string {
  return process.env.SEED_DEMO_PASSWORD?.trim() || 'DemoPetCare123!';
}

export function deterministicUuid(name: string): string {
  const nsBytes = uuidToBytes(SEED_NAMESPACE);
  const nameBytes = new TextEncoder().encode(name);
  const hash = createHash('sha1')
    .update(Buffer.from([...nsBytes, ...nameBytes]))
    .digest();
  const b = Array.from(hash.subarray(0, 16));
  b[6] = (b[6] & 0x0f) | 0x50; // version 5
  b[8] = (b[8] & 0x3f) | 0x80; // RFC 4122 variant
  return formatUuid(b);
}

function uuidToBytes(uuid: string): number[] {
  const hex = uuid.replaceAll('-', '');
  const bytes: number[] = [];
  for (let i = 0; i < hex.length; i += 2) {
    bytes.push(parseInt(hex.slice(i, i + 2), 16));
  }
  return bytes;
}

function formatUuid(bytes: number[]): string {
  const hex = bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20, 32),
  ].join('-');
}

function hashIndex(seed: string, modulo: number): number {
  const hex = createHash('sha256').update(seed).digest('hex').slice(0, 8);
  return parseInt(hex, 16) % modulo;
}

export function createRng(seed: string | number) {
  const hex =
    typeof seed === 'string'
      ? deterministicUuid(seed).replaceAll('-', '').slice(0, 8)
      : String(seed);
  let s = parseInt(hex, 16) >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

export function pickRandom<T>(array: T[], rng: () => number): T {
  return array[Math.floor(rng() * array.length)];
}

export function shuffle<T>(array: T[], rng: () => number): T[] {
  const result = array.slice();
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function randomInt(min: number, max: number, rng: () => number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

// ---------------------------------------------------------------------------
// English person names
// ---------------------------------------------------------------------------

const LAST_NAMES = [
  'Anderson',
  'Bennett',
  'Carter',
  'Donovan',
  'Edwards',
  'Foster',
  'Grant',
  'Harrison',
  'Jackson',
  'Keller',
  'Lawson',
  'Mitchell',
  'Nelson',
  'Oliver',
  'Parker',
  'Quinn',
  'Reed',
  'Sullivan',
  'Turner',
  'Walker',
  'Young',
  'Brooks',
  'Collins',
  'Dawson',
  'Ellis',
  'Fletcher',
  'Gray',
  'Hayes',
  'Hughes',
  'Morris',
];

const MALE_FIRST_NAMES = [
  'James',
  'Daniel',
  'Michael',
  'Ethan',
  'Nathan',
  'Lucas',
  'Henry',
  'Owen',
  'Samuel',
  'Benjamin',
  'Thomas',
  'Andrew',
  'Ryan',
  'Jacob',
  'Leo',
  'Adam',
  'Caleb',
  'Dylan',
  'Julian',
  'Miles',
  'Noah',
  'Peter',
  'Simon',
  'Victor',
];

const FEMALE_FIRST_NAMES = [
  'Emma',
  'Olivia',
  'Sophia',
  'Ava',
  'Mia',
  'Charlotte',
  'Amelia',
  'Harper',
  'Evelyn',
  'Abigail',
  'Ella',
  'Scarlett',
  'Grace',
  'Chloe',
  'Lily',
  'Hannah',
  'Zoe',
  'Nora',
  'Claire',
  'Audrey',
  'Stella',
  'Violet',
  'Julia',
  'Alice',
];

export interface PersonName {
  fullName: string;
  gender: 'Male' | 'Female';
}

export function randomPersonName(rng: () => number): PersonName {
  const gender = rng() < 0.5 ? 'Male' : 'Female';
  const firsts = gender === 'Male' ? MALE_FIRST_NAMES : FEMALE_FIRST_NAMES;
  const first = pickRandom(firsts, rng);
  const last = pickRandom(LAST_NAMES, rng);
  return { fullName: `${first} ${last}`, gender };
}

// ---------------------------------------------------------------------------
// Cities (real city-center coordinates in Vietnam)
// ---------------------------------------------------------------------------

export interface City {
  name: string;
  latitude: string;
  longitude: string;
}

export const VIETNAMESE_CITIES: City[] = [
  { name: 'Ho Chi Minh City', latitude: '10.7769', longitude: '106.7009' },
  { name: 'Hanoi', latitude: '21.0285', longitude: '105.8542' },
  { name: 'Da Nang', latitude: '16.0544', longitude: '108.2025' },
  { name: 'Can Tho', latitude: '10.0452', longitude: '105.7469' },
  { name: 'Hai Phong', latitude: '20.8449', longitude: '106.6881' },
  { name: 'Hue', latitude: '16.4637', longitude: '107.5909' },
  { name: 'Da Lat', latitude: '11.9404', longitude: '108.4583' },
  { name: 'Nha Trang', latitude: '12.2390', longitude: '109.1726' },
  { name: 'Vung Tau', latitude: '10.3460', longitude: '107.0843' },
  { name: 'Bien Hoa', latitude: '10.9446', longitude: '106.8234' },
  { name: 'Thu Dau Mot', latitude: '10.9804', longitude: '106.6519' },
  { name: 'Buon Ma Thuot', latitude: '12.6661', longitude: '108.0452' },
  { name: 'Rach Gia', latitude: '9.9817', longitude: '105.0829' },
  { name: 'Long Xuyen', latitude: '10.3865', longitude: '105.4352' },
  { name: 'My Tho', latitude: '10.3569', longitude: '106.3520' },
  { name: 'Vinh', latitude: '18.6734', longitude: '105.6919' },
  { name: 'Quang Ngai', latitude: '15.1226', longitude: '108.8024' },
];

export function findCity(name: string): City {
  const city = VIETNAMESE_CITIES.find((item) => item.name === name);
  if (!city) {
    throw new Error(`Unknown city: ${name}`);
  }
  return city;
}

// ---------------------------------------------------------------------------
// Bulk demo clinics (25, making 30 clinics with the 5 core clinics)
// ---------------------------------------------------------------------------

export interface BulkClinicDefinition {
  name: string;
  city: string;
  address: string;
  description: string;
}

export const BULK_CLINICS: BulkClinicDefinition[] = [
  {
    name: 'Green Paws Veterinary Clinic',
    city: 'Ho Chi Minh City',
    address: '72 Nguyen Trai, District 1',
    description:
      'Green Paws Veterinary Clinic is a neighborhood practice in central Ho Chi Minh City built around gentle, low-stress handling. Our team provides wellness examinations, core vaccinations, parasite prevention, and nutritional counselling for dogs and cats of every age. The clinic includes a quiet examination suite, an in-house laboratory for rapid blood and urine testing, and a separate recovery area for day procedures. Our veterinarians take time to explain each finding in clear language and work with owners to build practical preventive care plans. From a puppy check-up to ongoing care for senior pets, we aim to make every visit calm, informative, and reassuring for the whole family.',
  },
  {
    name: 'Harmony Pet Hospital',
    city: 'Ho Chi Minh City',
    address: '245 Cach Mang Thang Tam, District 10',
    description:
      'Harmony Pet Hospital offers coordinated medical and surgical care under one roof in District 10. Our services cover routine health checks, diagnostic imaging, soft tissue surgery, dentistry, and overnight monitoring for patients recovering from procedures. With digital radiography, ultrasound, and a monitored operating theatre, our veterinary team can investigate complex cases quickly and safely. We believe in transparent communication, so every treatment plan comes with clear estimates and follow-up instructions. Families appreciate our organized appointment system, caring nursing staff, and the calm environment we maintain for nervous animals.',
  },
  {
    name: 'Lotus Animal Clinic',
    city: 'Hanoi',
    address: '38 Trang Tien, Hoan Kiem District',
    description:
      'Lotus Animal Clinic is a trusted companion animal practice in the heart of Hanoi. We focus on preventive medicine, early diagnosis, and long-term health support for dogs and cats. Services include comprehensive physical examinations, vaccination programmes, blood testing, dental care, and minor surgery. Our clinic combines modern diagnostic equipment with a warm, welcoming space designed to reduce stress for pets and their owners. The veterinary team regularly attends continuing education courses to stay current with evidence-based care. Whether you need a quick health check or a detailed plan for a chronic condition, we are here to help your companion live a healthier, happier life.',
  },
  {
    name: 'Blue Cedar Veterinary Center',
    city: 'Da Nang',
    address: '120 Bach Dang, Hai Chau District',
    description:
      'Blue Cedar Veterinary Center serves pet families across Da Nang with modern diagnostics and compassionate care. Our facility offers wellness examinations, vaccinations, microchipping, laboratory testing, digital imaging, and general surgery. We place strong emphasis on infection control and patient comfort, with a dedicated isolation room and soft, secure housing for hospitalized pets. Our veterinarians work closely with owners to identify health risks early and tailor preventive plans to each animal. Convenient appointment scheduling and clear written discharge notes make it easy for busy families to follow every recommendation and keep their pets healthy year-round.',
  },
  {
    name: 'Golden Whiskers Cat Clinic',
    city: 'Ho Chi Minh City',
    address: '15 Phan Xich Long, Phu Nhuan District',
    description:
      'Golden Whiskers Cat Clinic is a feline-only practice designed around the special needs of cats. Our waiting area is quiet and separated, and every examination room includes gentle handling tools to keep visits calm. We provide feline wellness checks, FVRCP and rabies vaccinations, dental assessments, urinary health screening, and nutritional guidance. Our veterinarians have advanced training in feline medicine and understand how subtle cat symptoms can be. By focusing only on cats, we reduce stress and improve the quality of care. Owners trust us for patient explanations, thorough examinations, and thoughtful follow-up support for cats of all ages.',
  },
  {
    name: 'Seaside Pet Care',
    city: 'Nha Trang',
    address: '86 Tran Phu, Loc Tho Ward',
    description:
      'Seaside Pet Care provides friendly, thorough veterinary services in central Nha Trang. Our team handles wellness visits, vaccinations, parasite control, skin and ear problems, and routine surgeries for dogs and cats. The clinic is equipped with an in-house blood analyser, ultrasound, and a clean surgical suite, allowing us to diagnose and treat many conditions on site. We know pets can find travel and clinic visits stressful, so our staff use calm handling and give owners plenty of time to ask questions. From young puppies to senior companions, we are committed to practical care that fits each family.',
  },
  {
    name: 'Highland Paws Veterinary Clinic',
    city: 'Da Lat',
    address: '27 Nguyen Van Cu, Da Lat',
    description:
      'Highland Paws Veterinary Clinic offers complete companion animal care in the cool highlands of Da Lat. Our services range from preventive health examinations and vaccination schedules to diagnostic testing, dentistry, and elective surgery. The clinic is built with a bright examination area, a quiet inpatient room, and modern equipment for blood work and imaging. Our veterinary team values prevention and works with owners to monitor weight, dental health, and joint comfort as pets age. We also provide practical advice for animals living in cooler mountain weather. Every visit ends with clear home-care instructions and a follow-up plan.',
  },
  {
    name: 'Mekong Pet Hospital',
    city: 'Can Tho',
    address: '210 Tran Hung Dao, Ninh Kieu District',
    description:
      'Mekong Pet Hospital is a full-service veterinary facility caring for dogs and cats in Can Tho and the surrounding delta region. We provide wellness examinations, vaccinations, deworming, laboratory diagnostics, diagnostic imaging, and soft tissue surgery. Our hospital has a dedicated treatment area, an operating room, and comfortable cages for monitored recovery. The veterinary team emphasizes preventive education, helping families recognize early signs of illness and maintain good nutrition and dental care. We are proud of our responsive service, clear treatment estimates, and warm approach to every pet that comes through our doors.',
  },
  {
    name: 'Harborview Animal Clinic',
    city: 'Hai Phong',
    address: '54 Le Duan, Ngo Quyen District',
    description:
      'Harborview Animal Clinic delivers reliable veterinary care to pet owners across Hai Phong. Our clinic offers general consultations, vaccination services, blood and faecal testing, dental cleaning, and routine surgical procedures. With modern examination rooms and a well-equipped laboratory, our team can assess many health concerns during a single visit. We believe good veterinary care starts with listening, so we take a full history and explain our findings carefully. Our staff are experienced with nervous pets and use gentle restraint and patience. We also provide follow-up calls and written care plans to support recovery at home.',
  },
  {
    name: 'Imperial City Pet Clinic',
    city: 'Hue',
    address: '19 Nguyen Sinh Cung, Hue',
    description:
      'Imperial City Pet Clinic is a community-focused practice providing quality care for companion animals in Hue. We offer preventive wellness examinations, puppy and kitten vaccination courses, parasite control, nutritional counselling, and treatment for common illnesses. Our facilities include a clean examination room, a small diagnostic laboratory, and a quiet area for recovering patients. The veterinary team takes pride in offering honest advice and affordable care plans for local families. We also work to make visits as stress-free as possible with calm handling and flexible appointment times. Your pet’s health and comfort guide every decision we make.',
  },
  {
    name: 'Sunshine Paws Vet Center',
    city: 'Vung Tau',
    address: '140 Ba Cu, Vung Tau',
    description:
      'Sunshine Paws Vet Center provides coastal pet families with modern, compassionate veterinary care. Our services cover wellness examinations, vaccinations, dermatology, ear care, dentistry, and minor surgery. Equipped with digital X-ray, ultrasound, and rapid laboratory testing, the clinic can investigate injuries and illnesses efficiently. Our veterinarians focus on clear communication and shared decision-making, so owners understand every option and cost before treatment begins. We maintain a bright, clean facility with separate waiting spaces for dogs and cats to keep the atmosphere calm. Whether your pet needs a routine check or extra support for a chronic condition, we are ready to help.',
  },
  {
    name: 'Maple Leaf Veterinary Clinic',
    city: 'Hanoi',
    address: '92 Xuan Thuy, Cau Giay District',
    description:
      'Maple Leaf Veterinary Clinic is a modern small animal practice serving families in west Hanoi. We offer comprehensive health checks, vaccination plans, blood testing, dental cleaning, and surgical procedures in a well-equipped facility. Our clinic includes a spacious examination area, an in-house laboratory, and a monitored recovery space for post-operative patients. The veterinary team believes that prevention and owner education are the foundation of long-term health, so each visit includes practical guidance on nutrition, dental care, and behaviour. We keep appointments on time and provide clear written summaries, making it easy for owners to follow treatment plans at home.',
  },
  {
    name: 'Little Companions Animal Clinic',
    city: 'Ho Chi Minh City',
    address: '63 Quang Trung, Go Vap District',
    description:
      'Little Companions Animal Clinic specializes in the health and wellbeing of small dogs and cats. Our services include wellness examinations, vaccinations, parasite prevention, dental assessments, and treatment for skin and digestive problems. The clinic features a comfortable examination room, a compact laboratory, and a quiet recovery area tailored for smaller patients. Our veterinary team is experienced with toy breeds and senior animals, and we adjust handling and treatment to each pet’s size and temperament. We also offer practical nutrition and home-care advice for busy owners. Our goal is to make quality veterinary care accessible and friendly.',
  },
  {
    name: 'Riverbend Pet Hospital',
    city: 'Bien Hoa',
    address: '178 Nguyen Ai Quoc, Bien Hoa',
    description:
      'Riverbend Pet Hospital provides dependable medical and surgical care for pets in Bien Hoa. Our hospital offers routine examinations, vaccination programmes, laboratory diagnostics, imaging, dentistry, and soft tissue surgery. We maintain a dedicated treatment room, a sterile operating area, and comfortable housing for patients needing close observation. Our veterinarians work as a team to review difficult cases and choose the safest approach for each animal. We value transparent pricing and explain treatment options before care begins. From preventive check-ups to urgent illness, pet owners can count on our staff for careful assessment, clear updates, and supportive follow-up.',
  },
  {
    name: 'Binh Duong Paws Clinic',
    city: 'Thu Dau Mot',
    address: '48 Dinh Bo Linh, Thu Dau Mot',
    description:
      'Binh Duong Paws Clinic is a welcoming veterinary practice serving pet owners in Thu Dau Mot. We offer general consultations, vaccinations, deworming, nutrition support, dental care, and routine surgeries for dogs and cats. Our clinic has a clean examination area, an in-house laboratory, and a quiet space for recovering patients. We believe in building long-term relationships with pet families and keeping health records organized so every visit starts with a complete picture. Our veterinary team takes time to answer questions and provide realistic care plans that owners can follow comfortably at home. We are committed to gentle, professional care.',
  },
  {
    name: 'Central Highlands Animal Care',
    city: 'Buon Ma Thuot',
    address: '33 Le Duan, Buon Ma Thuot',
    description:
      'Central Highlands Animal Care provides veterinary services for companion animals and working pets in Buon Ma Thuot. Our clinic offers health examinations, vaccinations, parasite control, wound care, laboratory testing, and general surgery. The facility includes a practical treatment area, diagnostic equipment, and secure housing for hospitalized animals. Our veterinary team understands the region’s climate and common seasonal health risks, and we offer tailored advice on prevention and nutrition. We aim to provide reliable care close to home, with clear estimates and friendly service. Owners appreciate our patient approach and our dedication to keeping animals comfortable throughout diagnosis and recovery.',
  },
  {
    name: 'Delta Paws Veterinary Clinic',
    city: 'Long Xuyen',
    address: '102 Tran Hung Dao, Long Xuyen',
    description:
      'Delta Paws Veterinary Clinic offers accessible, professional care for dogs and cats in Long Xuyen. Our services include wellness examinations, vaccinations, deworming, blood testing, dental cleaning, and minor surgery. The clinic is equipped with an examination room, a small laboratory, and a comfortable inpatient area for short stays. Our veterinarians focus on preventive health and early detection, helping owners manage common conditions before they become serious. We explain findings clearly and offer practical home-care guidance suited to local living conditions. Whether visiting for a healthy check-up or an unexpected illness, pet owners receive attentive, respectful service.',
  },
  {
    name: 'Kien Giang Pet Health Center',
    city: 'Rach Gia',
    address: '61 Nguyen Trung Truc, Rach Gia',
    description:
      'Kien Giang Pet Health Center provides essential veterinary care for pets across Rach Gia. Our clinic offers health examinations, vaccinations, parasite control, laboratory diagnostics, wound treatment, and elective surgery. We maintain a clean examination room, a diagnostic corner, and secure housing for patients recovering from treatment. Our veterinary team is committed to continuous learning and uses current guidelines for prevention and therapy. We take time to listen to owners and explain each recommendation in simple terms. Our goal is to deliver dependable care, fair pricing, and a calm experience for every pet that visits us.',
  },
  {
    name: 'Tien Giang Animal Clinic',
    city: 'My Tho',
    address: '29 Le Thi Hong Gam, My Tho',
    description:
      'Tien Giang Animal Clinic is a friendly practice serving pet families in My Tho. We provide wellness check-ups, vaccination courses, deworming, nutritional advice, dental care, and routine surgical procedures. Our facility includes a bright examination room, an in-house laboratory, and a quiet recovery space. The veterinary team prioritizes prevention and owner education, helping families recognize early signs of illness and build healthy routines for their animals. We also support pets with chronic conditions through regular monitoring and clear treatment plans. Our staff aim to make each visit efficient, informative, and comfortable for both pets and their owners.',
  },
  {
    name: 'Nghe An Pet Hospital',
    city: 'Vinh',
    address: '154 Nguyen Thi Minh Khai, Vinh',
    description:
      'Nghe An Pet Hospital delivers coordinated medical and surgical care to companion animals in Vinh. Our services cover wellness examinations, vaccinations, diagnostic testing, dental care, and soft tissue surgery. The hospital has a dedicated treatment area, an operating room, and comfortable cages for monitored recovery. Our veterinary team works together on complex cases and keeps owners informed at every stage of care. We emphasize preventive medicine and practical nutrition advice, particularly for puppies, kittens, and senior pets. With organized records, transparent estimates, and caring staff, we strive to be a dependable health partner for local pet families.',
  },
  {
    name: 'Quang Ngai Veterinary Center',
    city: 'Quang Ngai',
    address: '88 Hung Vuong, Quang Ngai',
    description:
      'Quang Ngai Veterinary Center provides professional care for dogs and cats throughout the province. Our services include general health checks, vaccination schedules, parasite prevention, laboratory testing, wound care, and minor surgery. The clinic is equipped with a clean examination room, basic diagnostic instruments, and a calm inpatient area. Our veterinary team focuses on prevention, early diagnosis, and clear guidance for owners. We keep our approach practical and affordable so families can maintain regular care for their pets. Whether your companion needs a routine visit or treatment for an illness, our staff will provide attentive service and a clear follow-up plan.',
  },
  {
    name: 'West Lake Animal Hospital',
    city: 'Hanoi',
    address: '205 Lac Long Quan, Tay Ho District',
    description:
      'West Lake Animal Hospital is a full-service veterinary hospital near Hanoi’s West Lake. We provide emergency assessment, wellness examinations, vaccinations, diagnostic imaging, laboratory testing, dentistry, and surgery. Our hospital has a modern treatment area, digital X-ray, ultrasound, and monitored housing for hospitalized patients. The veterinary team follows structured protocols to ensure safe anesthesia and careful post-operative care. We value clear communication with owners and provide detailed discharge instructions after every procedure. With separate waiting areas for cats and dogs, we work to keep visits calm and organized for both pets and their families.',
  },
  {
    name: 'Thao Dien Pet Clinic',
    city: 'Ho Chi Minh City',
    address: '34 Nguyen Van Huong, Thu Duc City',
    description:
      'Thao Dien Pet Clinic offers modern, personalized veterinary care in the Thao Dien neighborhood of Thu Duc City. Our services include preventive wellness plans, vaccinations, international travel health documentation, parasite control, dental cleaning, and general surgery. The clinic is designed with a calm, boutique atmosphere, featuring a quiet examination room and an in-house laboratory for quick results. Our veterinarians take time to understand each pet’s lifestyle and tailor care accordingly. We provide detailed records and clear follow-up advice, which makes us a popular choice for local families and expatriate pet owners alike.',
  },
  {
    name: 'My Khe Pet Clinic',
    city: 'Da Nang',
    address: '39 Vo Nguyen Giap, Son Tra District',
    description:
      'My Khe Pet Clinic provides attentive veterinary care in the coastal Son Tra district of Da Nang. We offer wellness examinations, vaccination programmes, parasite prevention, skin and ear treatment, blood testing, and routine surgery for dogs and cats. Our clinic includes a clean examination room, a compact laboratory, and a comfortable recovery area. The veterinary team focuses on gentle handling and clear explanations, helping owners feel confident about treatment decisions. We also provide preventive advice for pets that spend time outdoors near the beach. Our goal is to keep every pet healthy, comfortable, and well supported.',
  },
  {
    name: 'Saigon East Animal Hospital',
    city: 'Ho Chi Minh City',
    address: '312 Vo Van Kiet, District 5',
    description:
      'Saigon East Animal Hospital provides comprehensive veterinary care in District 5. Our hospital offers wellness examinations, vaccinations, laboratory diagnostics, digital imaging, dental procedures, and soft tissue surgery. A dedicated treatment area and monitored recovery cages allow us to care for patients with urgent needs. Our veterinary team reviews each case carefully and discusses treatment options and costs before starting care. We emphasize preventive health and help owners manage chronic conditions with practical plans. With organized records and a caring nursing team, we aim to make every visit safe, clear, and reassuring for pets and their families.',
  },
];

// ---------------------------------------------------------------------------
// Service definitions (English, reused across demo clinics)
// ---------------------------------------------------------------------------

export interface ServiceDefinition {
  name: string;
  description: string | null;
  symptoms: string | null;
  price: string;
  durationMinutes: number;
}

export const SERVICE_DEFINITIONS: ServiceDefinition[] = [
  {
    name: 'General Check-up',
    description:
      'A complete physical examination covering temperature, heart and lung sounds, weight, dental health, skin, eyes, ears, and mobility. Ideal for annual wellness visits, new pets, or pets showing mild changes in appetite or behaviour. The veterinarian explains findings clearly and recommends any needed follow-up tests or preventive care.',
    symptoms:
      'Fever, vomiting, diarrhoea, loss of appetite, coughing, lethargy, weight change',
    price: '200000.00',
    durationMinutes: 30,
  },
  {
    name: 'Vaccination',
    description:
      'Core and lifestyle vaccinations for dogs and cats, including rabies, DHPP, and FVRCP, following current veterinary guidelines. Each visit includes a brief health check before the vaccine is given and a record of the next due date. This service helps protect pets from serious infectious diseases and supports long-term immunity.',
    symptoms:
      'Routine disease prevention, booster schedules, travel and boarding requirements',
    price: '350000.00',
    durationMinutes: 20,
  },
  {
    name: 'Preventive Wellness Plan',
    description:
      'A personalized preventive care consultation combining a physical exam, weight and nutrition review, parasite risk assessment, and vaccination planning. Suited to puppies, kittens, adult pets, and seniors. Owners receive a written schedule for the year so nothing important is missed.',
    symptoms:
      'Routine health planning, ageing pets, diet questions, parasite control',
    price: '250000.00',
    durationMinutes: 25,
  },
  {
    name: 'Dental Cleaning',
    description:
      'Professional removal of plaque and tartar above and below the gum line under safe sedation, followed by polishing and a dental health assessment. Used to treat bad breath, gingivitis, and loose teeth. Owners receive practical advice on home brushing and dental diets to maintain oral health.',
    symptoms:
      'Bad breath, bleeding gums, drooling, difficulty chewing, visible tartar',
    price: '450000.00',
    durationMinutes: 45,
  },
  {
    name: 'Digital X-ray Imaging',
    description:
      'High-quality radiographs of the chest, abdomen, limbs, or spine to assess bones, lungs, heart shape, and internal organs. Useful for injuries, coughing, lameness, suspected foreign bodies, and pre-surgical screening. Digital images are reviewed with the owner and can be shared with a specialist if needed.',
    symptoms:
      'Limping, swelling, coughing, trauma, suspected ingestion, abnormal posture',
    price: '500000.00',
    durationMinutes: 30,
  },
  {
    name: 'Ultrasound Examination',
    description:
      'Non-invasive real-time imaging of abdominal organs, pregnancy, and soft tissues. Helps investigate vomiting, abdominal pain, urinary changes, and unexplained weight loss. The procedure is painless and usually requires only gentle restraint or light clipping of the fur.',
    symptoms:
      'Abdominal pain, vomiting, urinary changes, pregnancy check, organ screening',
    price: '550000.00',
    durationMinutes: 30,
  },
  {
    name: 'Blood Testing',
    description:
      'Complete blood count and biochemical panels performed in our in-house laboratory for fast results. Used to assess anaemia, infection, organ function, hydration, and electrolyte balance. Recommended before anesthesia, for senior wellness screening, and when a pet is unwell.',
    symptoms:
      'Fever, weakness, pale gums, weight loss, pre-anesthetic screening, chronic illness',
    price: '350000.00',
    durationMinutes: 20,
  },
  {
    name: 'Fecal and Urine Analysis',
    description:
      'Laboratory testing of stool and urine samples to detect parasites, digestive disorders, urinary tract infection, crystals, and kidney problems. Results guide targeted treatment and help monitor recovery. Owners receive clear instructions on collecting samples at home when needed.',
    symptoms:
      'Diarrhoea, blood in stool, frequent urination, straining, accidents in the house',
    price: '300000.00',
    durationMinutes: 25,
  },
  {
    name: 'Spay and Neuter Surgery',
    description:
      'Elective surgical sterilization performed under general anesthesia with continuous monitoring and pain management. Benefits include reproductive disease prevention, population control, and reduced roaming behaviour. Each patient receives a pre-operative check, recovery support, and clear home-care instructions.',
    symptoms:
      'Routine sterilization, prevention of uterine infection, behavioural roaming',
    price: '1500000.00',
    durationMinutes: 90,
  },
  {
    name: 'Soft Tissue Surgery',
    description:
      'Surgical treatment of skin masses, wounds, abdominal conditions, and other soft tissue problems. The procedure includes anesthesia monitoring, sterile technique, and post-operative pain relief. Our team explains risks, preparation steps, and aftercare before surgery and provides a follow-up review.',
    symptoms:
      'Lumps, wounds, abscesses, abdominal pain, persistent vomiting, foreign body',
    price: '2500000.00',
    durationMinutes: 120,
  },
  {
    name: 'Emergency Care',
    description:
      'Urgent assessment and stabilization for serious injuries, breathing difficulty, poisoning, collapse, and other critical conditions. Our team acts quickly to provide oxygen support, IV fluids, pain relief, and emergency procedures. Owners receive clear updates and a plan for ongoing treatment or referral if needed.',
    symptoms:
      'Difficulty breathing, severe trauma, collapse, seizures, suspected poisoning, shock',
    price: '600000.00',
    durationMinutes: 30,
  },
  {
    name: 'Grooming and Bathing',
    description:
      'Gentle bathing, brushing, coat trimming, nail clipping, and ear cleaning tailored to each pet’s breed and skin needs. The service helps maintain skin and coat health, remove mats, and keep pets comfortable. Staff use calm handling and can adapt the session for anxious or senior animals.',
    symptoms: 'Matted coat, itchy skin, shedding, overgrown nails, strong odor',
    price: '220000.00',
    durationMinutes: 60,
  },
  {
    name: 'Parasite Prevention and Deworming',
    description:
      'Assessment of internal and external parasite risk with appropriate deworming and preventive medication. Helps treat roundworms, tapeworms, fleas, and ticks and prevents repeat infestation. Owners receive a simple prevention schedule suited to lifestyle and local climate.',
    symptoms:
      'Weight loss, bloated belly, diarrhoea, scratching, visible fleas, biting at skin',
    price: '120000.00',
    durationMinutes: 15,
  },
  {
    name: 'Microchipping',
    description:
      'Quick and safe implantation of a tiny identification microchip under the skin between the shoulder blades. Each chip is registered to the owner so lost pets can be traced. The procedure takes only a few minutes and can be combined with a wellness visit.',
    symptoms:
      'Permanent identification, lost pet prevention, travel preparation',
    price: '200000.00',
    durationMinutes: 15,
  },
  {
    name: 'Nutrition and Weight Management',
    description:
      'A consultation to review current diet, body condition score, and feeding routine, followed by a practical weight plan. Useful for overweight pets, picky eaters, growing puppies and kittens, and seniors with special needs. Owners receive portion guidance and follow-up checkpoints to track progress.',
    symptoms:
      'Obesity, weight loss, poor appetite, food intolerance, low energy',
    price: '160000.00',
    durationMinutes: 20,
  },
  {
    name: 'Acupuncture and Rehabilitation',
    description:
      'Supportive therapy using acupuncture, gentle massage, and controlled exercise to reduce pain and improve mobility. Helpful for arthritis, back discomfort, and recovery after surgery or injury. Sessions are tailored to the pet’s tolerance and used alongside standard veterinary care.',
    symptoms:
      'Arthritis, stiffness, back pain, reduced movement, post-surgical recovery',
    price: '300000.00',
    durationMinutes: 40,
  },
];

export function randomService(rng: () => number): ServiceDefinition {
  return pickRandom(SERVICE_DEFINITIONS, rng);
}

// ---------------------------------------------------------------------------
// Pet data (English)
// ---------------------------------------------------------------------------

export const DOG_BREEDS = [
  'Beagle',
  'Poodle',
  'Golden Retriever',
  'Labrador Retriever',
  'Pug',
  'Shiba Inu',
  'Siberian Husky',
  'Corgi',
  'Chihuahua',
  'French Bulldog',
  'Border Collie',
  'Australian Shepherd',
  'Dachshund',
  'Maltese',
];

export const CAT_BREEDS = [
  'British Shorthair',
  'Scottish Fold',
  'Maine Coon',
  'Siamese',
  'Persian',
  'Bengal',
  'Ragdoll',
  'Domestic Shorthair',
  'American Shorthair',
  'Sphynx',
];

const DOG_NAMES = [
  'Buddy',
  'Max',
  'Charlie',
  'Rocky',
  'Cooper',
  'Tucker',
  'Zeus',
  'Oliver',
  'Bear',
  'Duke',
  'Finn',
  'Milo',
  'Teddy',
  'Winston',
  'Buster',
  'Toby',
  'Riley',
  'Gus',
  'Jasper',
  'Louie',
  'Scout',
  'Archie',
  'Hugo',
  'Maple',
];

const CAT_NAMES = [
  'Bella',
  'Luna',
  'Lily',
  'Chloe',
  'Nala',
  'Coco',
  'Mango',
  'Kitty',
  'Sophie',
  'Mittens',
  'Pepper',
  'Cleo',
  'Willow',
  'Hazel',
  'Olive',
  'Ruby',
  'Ginger',
  'Pearl',
  'Daisy',
  'Rosie',
];

const DOG_COLORS = [
  'Golden',
  'Cream',
  'Black',
  'Brown',
  'White',
  'Tan',
  'Red',
  'Tri-color',
  'Black and tan',
  'Fawn',
];

const CAT_COLORS = [
  'Grey',
  'White',
  'Black',
  'Orange tabby',
  'Brown tabby',
  'Calico',
  'Cream',
  'Silver',
  'Tuxedo',
  'Tortoiseshell',
];

const PET_PERSONALITIES = [
  'friendly and affectionate',
  'curious and playful',
  'calm and gentle',
  'energetic and outgoing',
  'shy at first but very loyal',
  'confident and sociable',
  'gentle and independent',
  'cheerful and mischievous',
  'quiet and observant',
  'bold and adventurous',
];

const PET_ACTIVITIES = [
  'loves long walks through the neighborhood park',
  'enjoys chasing balls and playing fetch in the garden',
  'spends hours watching birds from a sunny window',
  'loves chasing feather toys around the living room',
  'enjoys tug-of-war with rope toys',
  'likes exploring new scents during outdoor walks',
  'prefers quiet naps in warm spots around the house',
  'enjoys puzzle toys and treat games',
  'loves splashing in shallow water on hot days',
  'enjoys greeting visitors at the front door',
];

const PET_TEMPERAMENTS = [
  'Gets along well with children and other pets',
  'Loves meeting new people',
  'Is calm during car rides and clinic visits',
  'Warms up quickly to new friends',
  'Is gentle with older adults',
  'Takes a little time to trust strangers',
  'Is patient and easy to handle at the vet',
  'Enjoys being brushed and petted',
];

const PET_CARE_NOTES = [
  'Owner brings them in for regular wellness exams and preventive care',
  'Owner prefers gentle handling and plenty of reassurance during visits',
  'Owner keeps a close eye on their weight and diet',
  'Owner schedules routine dental checks and vaccinations every year',
  'Owner likes clear written instructions after every appointment',
  'Owner uses positive training and a calm daily routine',
];

export interface PetDefinition {
  name: string;
  species: 'Dog' | 'Cat';
  breed: string;
  gender: 'Male' | 'Female';
  dateOfBirth: string;
  weight: string;
  color: string;
  notes: string;
}

export function petDescription(
  name: string,
  breed: string,
  rng: () => number,
): string {
  const personality = pickRandom(PET_PERSONALITIES, rng);
  const activity = pickRandom(PET_ACTIVITIES, rng);
  const temperament = pickRandom(PET_TEMPERAMENTS, rng);
  const care = pickRandom(PET_CARE_NOTES, rng);
  return `${name} is ${personality}, and this ${breed} ${activity}. ${temperament}. ${care}.`;
}

/**
 * Builds `count` distinct pets for one owner. Names come from shuffled pools
 * so the same owner never has two pets with the same name.
 */
export function buildPetDefinitions(
  rng: () => number,
  count: number,
): PetDefinition[] {
  const dogNames = shuffle([...DOG_NAMES], rng);
  const catNames = shuffle([...CAT_NAMES], rng);
  const definitionRng = createRng(`pets-defs-${Math.floor(rng() * 1e9)}`);
  const pets: PetDefinition[] = [];
  let dogNameIndex = 0;
  let catNameIndex = 0;

  for (let i = 0; i < count; i++) {
    const species = definitionRng() < 0.6 ? 'Dog' : 'Cat';
    const name =
      species === 'Dog' ? dogNames[dogNameIndex++] : catNames[catNameIndex++];
    const breed = pickRandom(
      species === 'Dog' ? DOG_BREEDS : CAT_BREEDS,
      definitionRng,
    );
    const gender = definitionRng() < 0.5 ? 'Male' : 'Female';
    const year = 2018 + randomInt(0, 7, definitionRng);
    const month = randomInt(1, 12, definitionRng);
    const day = randomInt(1, 28, definitionRng);
    const weightKg =
      species === 'Dog'
        ? `${randomInt(3, 38, definitionRng)}.${randomInt(0, 9, definitionRng)}`
        : `${randomInt(2, 8, definitionRng)}.${randomInt(0, 9, definitionRng)}`;
    const color = pickRandom(
      species === 'Dog' ? DOG_COLORS : CAT_COLORS,
      definitionRng,
    );

    pets.push({
      name,
      species,
      breed,
      gender,
      dateOfBirth: `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      weight: weightKg,
      color,
      notes: petDescription(name, breed, definitionRng),
    });
  }
  return pets;
}

// ---------------------------------------------------------------------------
// Images (stable, publicly accessible, category-specific photos)
// ---------------------------------------------------------------------------

const CLINIC_IMAGE_BASE_URL =
  'https://ik.imagekit.io/bonkp/petcare/demo/clinics';

const CAT_AVATAR_BASE_URL =
  'https://ik.imagekit.io/bonkp/petcare/demo/pets/cats';

// 30 distinct veterinary clinic photos hosted on ImageKit (allowed by the
const CLINIC_IMAGE_URLS = Array.from(
  { length: 30 },
  (_, index) =>
    `${CLINIC_IMAGE_BASE_URL}/clinic-${String(index + 1).padStart(2, '0')}.jpg`,
);

// 32 distinct cat photos hosted on ImageKit. Used instead of placecats.com,
// whose separate IDs return the same image.
const CAT_AVATAR_URLS = Array.from(
  { length: 32 },
  (_, index) =>
    `${CAT_AVATAR_BASE_URL}/cat-${String(index + 1).padStart(2, '0')}.jpg`,
);

export function userAvatarUrl(
  seed: string,
  gender?: 'Male' | 'Female',
  index?: number,
): string {
  const set =
    gender === 'Male'
      ? 'men'
      : gender === 'Female'
        ? 'women'
        : hashIndex(seed + '-gender', 2) === 0
          ? 'men'
          : 'women';
  const portraitIndex =
    index !== undefined ? (index - 1) % 100 : hashIndex(seed + '-avatar', 100);
  return `https://randomuser.me/api/portraits/${set}/${portraitIndex}.jpg`;
}

export function petAvatarUrl(species: string, index: number): string {
  if (species === 'Dog') {
    const id = 1 + ((index - 1) % 80);
    return `https://placedog.net/400/400?id=${id}`;
  }
  return CAT_AVATAR_URLS[(index - 1) % CAT_AVATAR_URLS.length];
}

export function optionalAvatarUrl(
  url: string,
  seed: string,
  includePercent = 70,
): string | null {
  return hashIndex(`optional-avatar-${seed}`, 100) < includePercent
    ? url
    : null;
}

export function clinicImageUrl(index: number): string {
  return CLINIC_IMAGE_URLS[index % CLINIC_IMAGE_URLS.length];
}

export interface DemoPrescriptionItemDefinition {
  medicationName: string;
  dosage: string;
  frequency: string;
  durationDays: number;
  instructions: string;
}

export interface DemoMedicalScenario {
  examinationNotes: string;
  treatmentNotes: string;
  diagnosis: {
    name: string;
    description: string;
    severity: 'MILD' | 'MODERATE' | 'SEVERE';
  };
  prescription: {
    instructions: string;
    items: DemoPrescriptionItemDefinition[];
  };
}

export const DEMO_MEDICAL_SCENARIOS: DemoMedicalScenario[] = [
  {
    examinationNotes:
      'Presented for an annual wellness examination. The owner reports a normal appetite, steady activity level, and no vomiting or diarrhoea. Physical examination showed a bright and alert patient with a temperature of 38.4 C, clear lungs, and a regular heart rhythm. Mild tartar was visible on the upper molars, and body condition was ideal. No masses or joint pain were found.',
    treatmentNotes:
      'Routine wellness care completed. Dental cleaning was discussed and scheduled for the next visit. Continue monthly parasite prevention and maintain current diet portions. Return for a dental check in six months or sooner if bad breath or drooling appears.',
    diagnosis: {
      name: 'Mild dental tartar',
      description:
        'Early plaque and tartar buildup on the upper molars without gum recession or tooth mobility.',
      severity: 'MILD',
    },
    prescription: {
      instructions:
        'Apply the dental gel after the evening meal. Monitor the gums for redness and bring the pet back if bleeding develops.',
      items: [
        {
          medicationName: 'Chlorhexidine 0.12% oral gel',
          dosage: '1 ml',
          frequency: 'once daily',
          durationDays: 14,
          instructions:
            'Apply gently along the gum line with a soft finger brush.',
        },
        {
          medicationName: 'Omega-3 fish oil',
          dosage: '500 mg',
          frequency: 'once daily',
          durationDays: 30,
          instructions: 'Give with food to support skin and coat health.',
        },
      ],
    },
  },
  {
    examinationNotes:
      'Presented with a two-week history of scratching at the flanks and licking the paws. The owner noticed redness and slight hair loss on the belly. Examination found dry, inflamed skin with small crusts but no open sores. Flea and tick prevention is current. Temperature and appetite are normal, and no other abnormalities were found on physical examination.',
    treatmentNotes:
      'Mild allergic dermatitis suspected. Start topical anti-inflammatory care and a short bath schedule with a soothing shampoo. Keep the pet away from scented cleaners and dusty bedding. Recheck in seven days; if itching continues, blood testing and allergy review are advised.',
    diagnosis: {
      name: 'Allergic dermatitis',
      description:
        'Mild superficial skin inflammation consistent with an environmental or contact allergy.',
      severity: 'MILD',
    },
    prescription: {
      instructions:
        'Apply a thin layer to the affected skin twice daily. Prevent licking for 15 minutes and stop use if the skin becomes more irritated.',
      items: [
        {
          medicationName: 'Hydrocortisone 1% cream',
          dosage: 'thin layer',
          frequency: 'twice daily',
          durationDays: 7,
          instructions: 'Apply only to reddened skin without open wounds.',
        },
        {
          medicationName: 'Omega-3 fish oil',
          dosage: '500 mg',
          frequency: 'once daily',
          durationDays: 30,
          instructions: 'Mix into food to support skin barrier repair.',
        },
      ],
    },
  },
  {
    examinationNotes:
      'Presented with head shaking and scratching at the right ear for four days. The owner noted a dark discharge and a mild odor. Otoscopy revealed redness and swelling of the ear canal with brown waxy debris. The eardrum appeared intact. The pet was otherwise bright, with a normal temperature and no signs of upper respiratory disease.',
    treatmentNotes:
      'Cleanse the ear canal daily to remove debris, then apply prescribed ear drops. Keep the ear dry and avoid cotton buds deep in the canal. Recheck in ten days to confirm that the inflammation has cleared.',
    diagnosis: {
      name: 'Otitis externa',
      description:
        'Inflammation of the external ear canal with waxy discharge and mild bacterial overgrowth on the right side.',
      severity: 'MODERATE',
    },
    prescription: {
      instructions:
        'Clean the ear first, wait ten minutes, then apply the drops. Stop treatment early only if the ear becomes more painful or swollen.',
      items: [
        {
          medicationName: 'Ear cleansing solution',
          dosage: '5 drops',
          frequency: 'once daily',
          durationDays: 10,
          instructions:
            'Fill the canal, massage the base gently, and wipe away debris.',
        },
        {
          medicationName: 'Enrofloxacin ear drops',
          dosage: '4 drops',
          frequency: 'twice daily',
          durationDays: 10,
          instructions: 'Apply to the affected right ear after cleaning.',
        },
        {
          medicationName: 'Meloxicam 1.5 mg/ml',
          dosage: '0.1 ml/kg',
          frequency: 'once daily',
          durationDays: 5,
          instructions:
            'Give with food to reduce ear discomfort and inflammation.',
        },
      ],
    },
  },
  {
    examinationNotes:
      'Presented with two days of vomiting and soft stools. The owner reports reduced appetite and one episode of vomiting after breakfast. Examination showed mild dehydration, a slightly tense abdomen, and normal temperature. Mucous membranes were pink. No foreign material was seen on abdominal palpation. A fecal sample was collected for testing.',
    treatmentNotes:
      'Mild gastroenteritis treated with subcutaneous fluids, an antiemetic injection, and a short course of metronidazole. Feed small, bland meals four times daily for three days and return to normal food gradually. Recheck if vomiting persists beyond 24 hours or if blood appears in the stool.',
    diagnosis: {
      name: 'Acute gastroenteritis',
      description:
        'Mild inflammation of the stomach and intestines with vomiting, soft stool, and reduced appetite.',
      severity: 'MODERATE',
    },
    prescription: {
      instructions:
        'Give medication with a small amount of bland food. Encourage water and monitor for vomiting or blood in the stool.',
      items: [
        {
          medicationName: 'Metronidazole 250 mg',
          dosage: '1/2 tablet',
          frequency: 'twice daily',
          durationDays: 5,
          instructions: 'Give with food to reduce stomach upset.',
        },
        {
          medicationName: 'Probiotic paste',
          dosage: '2 ml',
          frequency: 'once daily',
          durationDays: 7,
          instructions: 'Give between meals to support gut recovery.',
        },
      ],
    },
  },
  {
    examinationNotes:
      'Presented with a dry, honking cough and clear nasal discharge for five days. The owner reports the pet recently boarded at a kennel. Examination revealed a normal temperature, clear lung sounds, and mild redness of the throat. A paroxysmal cough was triggered during handling. Appetite and activity remain good, with no signs of pneumonia.',
    treatmentNotes:
      'Supportive care for suspected kennel cough. Keep the pet well hydrated, avoid dusty environments, and rest from dog parks for ten days. Use a harness instead of a collar to reduce throat irritation. Return if fever, yellow nasal discharge, or breathing difficulty develops.',
    diagnosis: {
      name: 'Upper respiratory tract infection',
      description:
        'Mild infectious cough and nasal discharge consistent with kennel cough complex.',
      severity: 'MODERATE',
    },
    prescription: {
      instructions:
        'Give the antibiotic with food for the full course. Use the cough support only when coughing is frequent or disturbing rest.',
      items: [
        {
          medicationName: 'Doxycycline 100 mg',
          dosage: '1 tablet',
          frequency: 'once daily',
          durationDays: 10,
          instructions: 'Give with food and a full glass of water.',
        },
        {
          medicationName: 'Honey-based cough syrup',
          dosage: '2 ml',
          frequency: 'twice daily',
          durationDays: 7,
          instructions: 'Give by mouth after meals to soothe the throat.',
        },
      ],
    },
  },
  {
    examinationNotes:
      'Presented for a post-operative check seven days after routine spay surgery. The owner reports good appetite and normal drinking. The incision is clean, dry, and well closed with no swelling or discharge. Suture sites look comfortable, and the patient is walking normally. Temperature is 38.2 C and the abdomen is soft and non-painful on palpation.',
    treatmentNotes:
      'Healing is progressing well. Continue restricted activity for one more week and keep the incision clean and dry. Finish the prescribed medication as directed. Return if swelling, discharge, or lethargy develops. Sutures are scheduled for removal in five days if needed.',
    diagnosis: {
      name: 'Normal post-operative recovery',
      description:
        'Surgical incision healing normally after spay procedure with no signs of infection or swelling.',
      severity: 'MILD',
    },
    prescription: {
      instructions:
        'Complete the anti-inflammatory and antibiotic course even if the pet seems fully recovered. Give both with food.',
      items: [
        {
          medicationName: 'Meloxicam 1.5 mg/ml',
          dosage: '0.1 ml/kg',
          frequency: 'once daily',
          durationDays: 4,
          instructions: 'Give with food for pain relief after surgery.',
        },
        {
          medicationName: 'Amoxicillin 250 mg',
          dosage: '1 capsule',
          frequency: 'twice daily',
          durationDays: 5,
          instructions: 'Finish the full course to prevent wound infection.',
        },
      ],
    },
  },
  {
    examinationNotes:
      'Presented with stiffness after rest and difficulty climbing stairs. The owner reports that the pet is slower on walks and hesitates when jumping. Examination showed reduced range of motion in both hip joints, mild muscle loss over the hindquarters, and discomfort on hip extension. Weight is slightly above the ideal range. Heart and lungs are normal.',
    treatmentNotes:
      'Mild joint disease with weight control as a priority. Begin a joint supplement and short-term anti-inflammatory pain relief. Switch to controlled leash walks on soft ground and avoid jumping onto furniture. Recheck in four weeks to review mobility and progress.',
    diagnosis: {
      name: 'Osteoarthritis',
      description:
        'Mild degenerative joint disease affecting the hip joints with stiffness and reduced range of motion.',
      severity: 'MODERATE',
    },
    prescription: {
      instructions:
        'Give the anti-inflammatory with food for five days, then continue the joint supplement long term. Stop the anti-inflammatory if vomiting occurs and contact the clinic.',
      items: [
        {
          medicationName: 'Carprofen 50 mg',
          dosage: '1/2 tablet',
          frequency: 'once daily',
          durationDays: 5,
          instructions: 'Give with a meal to reduce stomach irritation.',
        },
        {
          medicationName: 'Glucosamine and chondroitin tablet',
          dosage: '1 tablet',
          frequency: 'once daily',
          durationDays: 60,
          instructions: 'Give with food to support joint cartilage.',
        },
      ],
    },
  },
  {
    examinationNotes:
      'Presented with weight loss despite a good appetite and a mildly bloated abdomen. The owner noticed soft stool for a week. Examination showed a thin body condition, pale gums, and a rounded belly. A fecal sample was positive for roundworm eggs. Temperature was normal, and no other abnormalities were detected on physical examination.',
    treatmentNotes:
      'Intestinal roundworm infection treated with a deworming course. Repeat treatment in fourteen days and start monthly prevention. Wash bedding and clean food bowls thoroughly. Recheck weight in one month to confirm healthy regain.',
    diagnosis: {
      name: 'Intestinal roundworm infection',
      description:
        'Parasitic infection confirmed by fecal examination with mild weight loss and bloating.',
      severity: 'MILD',
    },
    prescription: {
      instructions:
        'Give the deworming dose with food. Repeat the same dose in fourteen days as directed. Clean up stool promptly and follow a monthly prevention schedule.',
      items: [
        {
          medicationName: 'Pyrantel pamoate suspension',
          dosage: '1 ml/kg',
          frequency: 'single dose now and repeat in 14 days',
          durationDays: 14,
          instructions: 'Shake well before dosing and give with a small meal.',
        },
      ],
    },
  },
  {
    examinationNotes:
      'Presented with redness and watery discharge from the left eye for three days. The owner noticed the pet squinting and rubbing the eye with a paw. Examination showed mild conjunctival swelling and clear to slightly cloudy discharge. The cornea remained clear under fluorescein staining. No foreign body was found, and vision appeared normal.',
    treatmentNotes:
      'Mild conjunctivitis treated with gentle saline flushing and antibiotic eye drops. Prevent scratching with an Elizabethan collar if needed. Avoid dusty litter or bath products near the face. Recheck in five days if redness or discharge persists.',
    diagnosis: {
      name: 'Conjunctivitis',
      description:
        'Mild inflammation of the conjunctiva in the left eye with redness and watery discharge.',
      severity: 'MILD',
    },
    prescription: {
      instructions:
        'Flush the eye with saline first, then apply one drop to the affected eye. Do not touch the dropper tip to the eye or skin.',
      items: [
        {
          medicationName: 'Preservative-free saline eye drops',
          dosage: '2 drops',
          frequency: 'three times daily',
          durationDays: 7,
          instructions: 'Use to flush away discharge before antibiotic drops.',
        },
        {
          medicationName: 'Tobramycin 0.3% eye drops',
          dosage: '1 drop',
          frequency: 'three times daily',
          durationDays: 5,
          instructions: 'Apply to the left eye only and wipe excess gently.',
        },
      ],
    },
  },
  {
    examinationNotes:
      'Presented with frequent small urinations and licking at the genital area for three days. The owner reports one accident outside the litter box. Examination showed a normal temperature, mild bladder discomfort on palpation, and concentrated urine. A urine sample showed white blood cells and bacteria, consistent with a urinary tract infection. No crystals were seen.',
    treatmentNotes:
      'Urinary tract infection treated with a course of antibiotic and increased water intake. Encourage wet food and provide extra litter boxes or more frequent walks. Repeat urine testing in ten days to confirm clearance. Return sooner if straining, blood in urine, or fever appears.',
    diagnosis: {
      name: 'Urinary tract infection',
      description:
        'Bacterial infection of the lower urinary tract with frequent urination and mild bladder discomfort.',
      severity: 'MODERATE',
    },
    prescription: {
      instructions:
        'Give the antibiotic with food and complete the full course. Increase water intake and monitor urination frequency daily.',
      items: [
        {
          medicationName: 'Amoxicillin-clavulanate 250 mg',
          dosage: '1/2 tablet',
          frequency: 'twice daily',
          durationDays: 10,
          instructions:
            'Give with food to improve absorption and reduce stomach upset.',
        },
        {
          medicationName: 'Urinary tract support supplement',
          dosage: '1 capsule',
          frequency: 'once daily',
          durationDays: 30,
          instructions: 'Mix into wet food to support bladder health.',
        },
      ],
    },
  },
  {
    examinationNotes:
      'Presented with strong bad breath and reluctance to chew hard food. Examination revealed moderate tartar accumulation, red and swollen gums, and bleeding on gentle probing around the upper premolars. One molar showed slight mobility. Temperature and appetite are normal. No facial swelling or nasal discharge was present.',
    treatmentNotes:
      'Moderate periodontal disease treated with a short antibiotic course and daily oral gel. Dental cleaning with possible extraction is recommended within four weeks. Switch to softened food until the dental procedure and begin home brushing with a pet-safe toothpaste.',
    diagnosis: {
      name: 'Periodontal disease',
      description:
        'Moderate tartar buildup and gum inflammation with one slightly mobile molar.',
      severity: 'MODERATE',
    },
    prescription: {
      instructions:
        'Give the antibiotic with food for seven days. Apply the oral gel after meals and monitor for bleeding or difficulty eating.',
      items: [
        {
          medicationName: 'Clindamycin 75 mg',
          dosage: '1 capsule',
          frequency: 'twice daily',
          durationDays: 7,
          instructions: 'Give with food and a small amount of water.',
        },
        {
          medicationName: 'Chlorhexidine 0.12% oral gel',
          dosage: '1 ml',
          frequency: 'once daily',
          durationDays: 14,
          instructions: 'Apply along the gum line after the evening meal.',
        },
      ],
    },
  },
  {
    examinationNotes:
      'Presented for a weight review. The owner reports low energy and occasional panting on short walks. Examination showed a body condition score of 7 out of 9 with fat covering the ribs and waist. Heart and lungs were normal, and the temperature was 38.3 C. No joint pain or skin problems were found. The pet is currently fed free-choice dry food with frequent treats.',
    treatmentNotes:
      'Weight management plan started. Measure daily food portions, reduce treats by half, and replace some kibble with a low-calorie vegetable snack. Aim for gradual weight loss of one to two percent per week. Recheck weight and body condition in four weeks.',
    diagnosis: {
      name: 'Overweight condition',
      description:
        'Mild to moderate excess body weight with a body condition score of 7 out of 9.',
      severity: 'MILD',
    },
    prescription: {
      instructions:
        'Give the supplement with the measured daily meal. Follow the feeding plan strictly and do not add extra treats.',
      items: [
        {
          medicationName: 'Omega-3 fish oil',
          dosage: '500 mg',
          frequency: 'once daily',
          durationDays: 30,
          instructions: 'Mix into the measured meal once daily.',
        },
        {
          medicationName: 'L-carnitine supplement',
          dosage: '250 mg',
          frequency: 'once daily',
          durationDays: 30,
          instructions: 'Give with food to support healthy metabolism.',
        },
      ],
    },
  },
];

export function pickMedicalScenario(seed: string): DemoMedicalScenario {
  return DEMO_MEDICAL_SCENARIOS[hashIndex(seed, DEMO_MEDICAL_SCENARIOS.length)];
}

// ---------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------

export function dateOffset(days: number): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: process.env.TZ || undefined,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(Date.now() + days * 24 * 60 * 60 * 1000));
}

// ---------------------------------------------------------------------------
// Idempotent upsert helpers
// ---------------------------------------------------------------------------

export async function ensureRole(
  dataSource: DataSource,
  name: RoleEnum,
  description: string,
): Promise<RoleEntity> {
  const repository = dataSource.getRepository(RoleEntity);
  let role = await repository.findOne({ where: { name } });
  if (role) {
    if (role.description !== description) {
      role.description = description;
      await repository.save(role);
    }
    return role;
  }
  role = repository.create({ name, description });
  return repository.save(role);
}

export async function ensureUsersHaveRoles(
  dataSource: DataSource,
): Promise<Map<RoleEnum, RoleEntity>> {
  const map = new Map<RoleEnum, RoleEntity>();
  const descriptions: Record<RoleEnum, string> = {
    [RoleEnum.ADMIN]: 'Administrator with full system access',
    [RoleEnum.CUSTOMER]: 'Customer who can search and book appointments',
    [RoleEnum.CLINIC_ADMIN]:
      'Clinic admin who manages appointments and medical records',
  };
  for (const roleName of [
    RoleEnum.ADMIN,
    RoleEnum.CLINIC_ADMIN,
    RoleEnum.CUSTOMER,
  ]) {
    map.set(
      roleName,
      await ensureRole(dataSource, roleName, descriptions[roleName]),
    );
  }
  return map;
}

export async function upsertUser(
  dataSource: DataSource,
  roles: Map<RoleEnum, RoleEntity>,
  input: {
    email: string;
    password: string;
    fullName: string;
    phone: string;
    role: RoleEnum;
    avatarUrl?: string | null;
    isActive?: boolean;
  },
): Promise<UserEntity> {
  const userRepo = dataSource.getRepository(UserEntity);
  const existing = await userRepo.findOne({ where: { email: input.email } });
  const roleEntity = roles.get(input.role);
  if (!roleEntity) {
    throw new Error(`Role ${input.role} not found.`);
  }

  const passwordHash = await hashPassword(input.password);
  if (existing) {
    existing.email = input.email;
    existing.password_hash = passwordHash;
    existing.full_name = input.fullName;
    existing.phone = input.phone;
    existing.is_active = input.isActive ?? true;
    existing.avatar_url = input.avatarUrl ?? null;
    existing.roles = [roleEntity];
    return userRepo.save(existing);
  }
  const user = userRepo.create({
    email: input.email,
    password_hash: passwordHash,
    full_name: input.fullName,
    phone: input.phone,
    is_active: input.isActive ?? true,
    avatar_url: input.avatarUrl ?? null,
    roles: [roleEntity],
  } as UserEntity);
  return userRepo.save(user);
}

export async function upsertClinic(
  dataSource: DataSource,
  input: {
    id?: string;
    name: string;
    description?: string | null;
    phone?: string | null;
    email?: string | null;
    address?: string | null;
    city?: string | null;
    latitude?: string | null;
    longitude?: string | null;
    logoUrl?: string | null;
    isActive?: boolean;
  },
): Promise<ClinicEntity> {
  const repository = dataSource.getRepository(ClinicEntity);
  let clinic: ClinicEntity | null = null;
  if (input.id) {
    clinic = await repository.findOne({ where: { id: input.id } });
  }
  if (!clinic && input.name) {
    clinic = await repository.findOne({ where: { name: input.name } });
  }

  const values = {
    name: input.name,
    description: input.description ?? null,
    phone: input.phone ?? null,
    email: input.email ?? null,
    address: input.address ?? null,
    city: input.city ?? null,
    latitude: input.latitude ?? null,
    longitude: input.longitude ?? null,
    logo_url: input.logoUrl ?? null,
    is_active: input.isActive ?? true,
  };

  if (clinic) {
    clinic.name = values.name;
    clinic.description = values.description;
    clinic.phone = values.phone;
    clinic.email = values.email;
    clinic.address = values.address;
    clinic.city = values.city;
    clinic.latitude = values.latitude;
    clinic.longitude = values.longitude;
    clinic.logo_url = values.logo_url;
    clinic.is_active = values.is_active;
    return repository.save(clinic);
  }
  const created = repository.create({
    id: input.id,
    ...values,
  } as ClinicEntity);
  return repository.save(created);
}

export async function ensureClinicAdminAssignment(
  dataSource: DataSource,
  userId: string,
  clinicId: string,
): Promise<void> {
  const repository = dataSource.getRepository(ClinicAdminEntity);
  const existing = await repository.findOne({
    where: { user_id: userId, clinic_id: clinicId },
  });
  if (existing) {
    return;
  }
  await repository.insert({
    user_id: userId,
    clinic_id: clinicId,
    joined_at: new Date(),
  });
}

export async function findClinicAdminUsers(
  dataSource: DataSource,
): Promise<UserEntity[]> {
  const userRepo = dataSource.getRepository(UserEntity);
  return userRepo
    .createQueryBuilder('user')
    .innerJoin('user.roles', 'role')
    .where('role.name = :role', { role: RoleEnum.CLINIC_ADMIN })
    .getMany();
}

export async function findCustomerUsers(
  dataSource: DataSource,
): Promise<UserEntity[]> {
  const userRepo = dataSource.getRepository(UserEntity);
  return userRepo
    .createQueryBuilder('user')
    .innerJoin('user.roles', 'role')
    .where('role.name = :role', { role: RoleEnum.CUSTOMER })
    .getMany();
}

export async function findClinics(
  dataSource: DataSource,
): Promise<ClinicEntity[]> {
  return dataSource.getRepository(ClinicEntity).find();
}

export async function findPetsByOwner(
  dataSource: DataSource,
  ownerUserId: string,
): Promise<PetEntity[]> {
  return dataSource.getRepository(PetEntity).find({
    where: { owner_user_id: ownerUserId, deleted_at: IsNull() },
  });
}

export async function findClinicServices(
  dataSource: DataSource,
  clinicId: string,
): Promise<ClinicServiceEntity[]> {
  return dataSource.getRepository(ClinicServiceEntity).find({
    where: { clinic_id: clinicId, deleted_at: IsNull() },
  });
}

export async function upsertClinicService(
  dataSource: DataSource,
  input: {
    id: string;
    clinicId: string;
    name: string;
    description?: string | null;
    symptoms?: string | null;
    price: string;
    durationMinutes: number;
    isActive?: boolean;
  },
): Promise<void> {
  const repository = dataSource.getRepository(ClinicServiceEntity);
  const existing = await repository.findOne({ where: { id: input.id } });
  if (existing) {
    existing.name = input.name;
    existing.description = input.description ?? null;
    existing.symptoms = input.symptoms ?? null;
    existing.price = input.price;
    existing.duration_minutes = input.durationMinutes;
    existing.is_active = input.isActive ?? existing.is_active;
    await repository.save(existing);
    return;
  }
  await repository.insert({
    id: input.id,
    clinic_id: input.clinicId,
    name: input.name,
    description: input.description ?? null,
    symptoms: input.symptoms ?? null,
    price: input.price,
    duration_minutes: input.durationMinutes,
    is_active: input.isActive ?? true,
  } as ClinicServiceEntity);
}
