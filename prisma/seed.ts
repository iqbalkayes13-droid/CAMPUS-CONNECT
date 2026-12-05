import { existsSync, readFileSync } from "fs";
import path from "path";
import bcrypt from "bcryptjs";
import prisma from "../lib/db";

function loadEnvIfNeeded(): void {
  const envPath = path.resolve(process.cwd(), ".env");
  if (!existsSync(envPath)) return;
  const content = readFileSync(envPath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let value = line.slice(eqIdx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

loadEnvIfNeeded();

const UNIVERSITIES = [
  { code: "DU", name: "University of Dhaka" },
  { code: "DIU", name: "Daffodil International University" },
  { code: "BUET", name: "Bangladesh University of Engineering and Technology" },
  { code: "NSU", name: "North South University" },
  { code: "BRACU", name: "BRAC University" },
  { code: "SUST", name: "Shahjalal University of Science and Technology" },
] as const;

const DEPARTMENTS = [
  { code: "CSE", name: "Computer Science and Engineering" },
  { code: "EEE", name: "Electrical and Electronic Engineering" },
  { code: "BBA", name: "Bachelor of Business Administration" },
  { code: "ENGLISH", name: "English" },
  { code: "LAW", name: "Law" },
  { code: "PHARMACY", name: "Pharmacy" },
] as const;

function requireEnvPassword(name: string): string {
  const value = process.env[name];
  if (!value || value.startsWith("REPLACE_WITH_") || value.length < 10) {
    throw new Error(
      `Missing or invalid ${name} in environment (must be at least 10 characters). Run \`npm run setup\` or set it in .env.`
    );
  }
  return value;
}

export async function runSeed(): Promise<void> {
  if (
    process.env.NODE_ENV === "production" &&
    process.env.ALLOW_DEMO_SEED !== "true"
  ) {
    throw new Error(
      "Refusing to run demo seed in production without ALLOW_DEMO_SEED=true"
    );
  }

  const studentPassword = requireEnvPassword("DEMO_STUDENT_PASSWORD");
  const organizerPassword = requireEnvPassword("DEMO_ORGANIZER_PASSWORD");
  const adminPassword = requireEnvPassword("DEMO_ADMIN_PASSWORD");

  const uniMap = new Map<string, string>();
  for (const uni of UNIVERSITIES) {
    const row = await prisma.university.upsert({
      where: { code: uni.code },
      update: { name: uni.name },
      create: { code: uni.code, name: uni.name },
    });
    uniMap.set(uni.code, row.id);
  }

  const deptMap = new Map<string, string>();
  for (const dept of DEPARTMENTS) {
    const row = await prisma.department.upsert({
      where: { code: dept.code },
      update: { name: dept.name },
      create: { code: dept.code, name: dept.name },
    });
    deptMap.set(dept.code, row.id);
  }

  const [studentHash, organizerHash, adminHash] = await Promise.all([
    bcrypt.hash(studentPassword, 12),
    bcrypt.hash(organizerPassword, 12),
    bcrypt.hash(adminPassword, 12),
  ]);

  const accounts = [
    {
      email: "student1@campusconnect.edu",
      name: "Ayesha Rahman (student1)",
      passwordHash: studentHash,
      role: "STUDENT",
      universityCode: "DIU",
      departmentCode: "CSE",
      degreeLevel: "BACHELORS",
    },
    {
      email: "student2@campusconnect.edu",
      name: "Tanvir Ahmed (student2)",
      passwordHash: studentHash,
      role: "STUDENT",
      universityCode: "DU",
      departmentCode: "CSE",
      degreeLevel: "MASTERS",
    },
    {
      email: "student3@campusconnect.edu",
      name: "Nadia Karim (student3)",
      passwordHash: studentHash,
      role: "STUDENT",
      universityCode: "NSU",
      departmentCode: "BBA",
      degreeLevel: "BACHELORS",
    },
    {
      email: "organizer1@campusconnect.edu",
      name: "Farhan Hossain (organizer1)",
      passwordHash: organizerHash,
      role: "ORGANIZER",
      universityCode: "BUET",
      departmentCode: "CSE",
      degreeLevel: "BACHELORS",
    },
    {
      email: "admin1@campusconnect.edu",
      name: "Dr. Mahbub Alam (admin1)",
      passwordHash: adminHash,
      role: "ADMIN",
      universityCode: "DU",
      departmentCode: "CSE",
      degreeLevel: "MASTERS",
    },
    {
      email: "student.nsu.cse@campusconnect.edu",
      name: "Rafiul Islam (NSU CSE)",
      passwordHash: studentHash,
      role: "STUDENT",
      universityCode: "NSU",
      departmentCode: "CSE",
      degreeLevel: "BACHELORS",
    },
  ] as const;

  const userMap = new Map<string, string>();
  for (const acc of accounts) {
    const universityId = uniMap.get(acc.universityCode);
    const departmentId = deptMap.get(acc.departmentCode);
    if (!universityId || !departmentId) {
      throw new Error(`Missing university or department for ${acc.email}`);
    }
    const normalizedEmail = acc.email.toLowerCase();
    const user = await prisma.user.upsert({
      where: { email: normalizedEmail },
      update: {
        name: acc.name,
        passwordHash: acc.passwordHash,
        role: acc.role,
        universityId,
        departmentId,
        degreeLevel: acc.degreeLevel,
        status: "ACTIVE",
        isDemo: true,
      },
      create: {
        email: normalizedEmail,
        name: acc.name,
        passwordHash: acc.passwordHash,
        role: acc.role,
        universityId,
        departmentId,
        degreeLevel: acc.degreeLevel,
        status: "ACTIVE",
        isDemo: true,
      },
    });
    userMap.set(normalizedEmail, user.id);
  }

  const student1Id = userMap.get("student1@campusconnect.edu")!;
  const student2Id = userMap.get("student2@campusconnect.edu")!;
  const student3Id = userMap.get("student3@campusconnect.edu")!;
  const studentNsuCseId = userMap.get("student.nsu.cse@campusconnect.edu")!;
  const organizer1Id = userMap.get("organizer1@campusconnect.edu")!;
  const admin1Id = userMap.get("admin1@campusconnect.edu")!;

  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;
  const hour = 60 * 60 * 1000;

  const eventsData = [
    // 12 PUBLISHED across 6 departments & 6 universities, mixing types/modes/fees, 4 deadlines < 7 days, 2 already past
    {
      id: "seed-event-01",
      title: "BUET National AI & Civic Hackathon",
      description: "Build impactful civic-tech and AI prototypes in 24 hours with mentors from academia and industry.",
      guidelines: "Teams of 2-4 students. Bring your student ID and laptop. Open-source libraries allowed.",
      eligibility: "Undergraduate & Master's students from any recognized university in Bangladesh.",
      eventType: "HACKATHON",
      mode: "OFFLINE",
      venue: "BUET Central Auditorium, Dhaka",
      onlineLink: null,
      uni: "BUET",
      dept: "CSE",
      fee: 500,
      prize: 120000,
      capacity: 120,
      deadlineOffsetDays: 3,
      startOffsetDays: 10,
      durationHours: 24,
      status: "PUBLISHED",
      rulebookUrl: "https://example.edu/rulebooks/buet-ai-hackathon.pdf",
      registrationUrl: "https://example.edu/register/buet-ai-hackathon",
      rejectionReason: null,
      submittedOffsetHours: -72,
    },
    {
      id: "seed-event-02",
      title: "DIU Inter-University Competitive Programming Contest",
      description: "Five-hour ICPC-style algorithmic programming contest testing data structures, graphs, and dynamic programming.",
      guidelines: "Teams of 3. Standard ICPC rules apply. Printed reference material up to 25 pages permitted.",
      eligibility: "BSc students enrolled in CSE, SWE, or related departments.",
      eventType: "COMPETITION",
      mode: "OFFLINE",
      venue: "Daffodil Smart City Convention Hall, Ashulia",
      onlineLink: null,
      uni: "DIU",
      dept: "CSE",
      fee: 800,
      prize: 75000,
      capacity: 90,
      deadlineOffsetDays: 5,
      startOffsetDays: 12,
      durationHours: 6,
      status: "PUBLISHED",
      rulebookUrl: "https://example.edu/rulebooks/diu-icpc.pdf",
      registrationUrl: null,
      rejectionReason: null,
      submittedOffsetHours: -68,
    },
    {
      id: "seed-event-03",
      title: "DU FinTech & Business Case Championship",
      description: "Analyze real-world emerging-market banking and digital payments cases before a panel of industry judges.",
      guidelines: "Submit a 10-slide executive deck for Round 1. Top 8 teams advance to the live final.",
      eligibility: "BBA and MBA students across all universities.",
      eventType: "COMPETITION",
      mode: "OFFLINE",
      venue: "Faculty of Business Studies Auditorium, DU",
      onlineLink: null,
      uni: "DU",
      dept: "BBA",
      fee: 600,
      prize: 60000,
      capacity: 80,
      deadlineOffsetDays: 4,
      startOffsetDays: 14,
      durationHours: 7,
      status: "PUBLISHED",
      rulebookUrl: "https://example.edu/rulebooks/du-fintech-case.pdf",
      registrationUrl: "https://example.edu/register/du-case",
      rejectionReason: null,
      submittedOffsetHours: -64,
    },
    {
      id: "seed-event-04",
      title: "NSU Smart Grid & Embedded IoT Workshop",
      description: "Hands-on online workshop covering ESP32 telemetry, MQTT brokers, and low-power sensor networks.",
      guidelines: "Install Arduino IDE or PlatformIO prior to the session. Simulation tools will be shared.",
      eligibility: "EEE, ECE, and CSE students interested in embedded systems.",
      eventType: "WORKSHOP",
      mode: "ONLINE",
      venue: null,
      onlineLink: "https://meet.example.edu/nsu-iot-workshop",
      uni: "NSU",
      dept: "EEE",
      fee: 0,
      prize: 0,
      capacity: 250,
      deadlineOffsetDays: 6,
      startOffsetDays: 8,
      durationHours: 3,
      status: "PUBLISHED",
      rulebookUrl: "https://example.edu/rulebooks/nsu-iot.pdf",
      registrationUrl: null,
      rejectionReason: null,
      submittedOffsetHours: -60,
    },
    {
      id: "seed-event-05",
      title: "BRACU Constitutional & Cyber Law Moot Seminar",
      description: "Interactive seminar on digital privacy, AI governance, and statutory interpretation in South Asia.",
      guidelines: "Reading packet circulated 48 hours prior. Questions encouraged during Q&A.",
      eligibility: "Law students and policy enthusiasts.",
      eventType: "SEMINAR",
      mode: "ONLINE",
      venue: null,
      onlineLink: "https://meet.example.edu/bracu-cyber-law",
      uni: "BRACU",
      dept: "LAW",
      fee: 0,
      prize: 10000,
      capacity: 200,
      deadlineOffsetDays: 9,
      startOffsetDays: 15,
      durationHours: 2,
      status: "PUBLISHED",
      rulebookUrl: "https://example.edu/rulebooks/bracu-law.pdf",
      registrationUrl: null,
      rejectionReason: null,
      submittedOffsetHours: -56,
    },
    {
      id: "seed-event-06",
      title: "SUST Clinical Pharmacology Research Symposium",
      description: "Annual seminar and poster presentation on antimicrobial resistance and herbal formulation screening.",
      guidelines: "Abstract limit 350 words. Follow APA citations.",
      eligibility: "Pharmacy and Life Sciences students (BPharm / MPharm).",
      eventType: "SEMINAR",
      mode: "OFFLINE",
      venue: "SUST Academic Building E, Sylhet",
      onlineLink: null,
      uni: "SUST",
      dept: "PHARMACY",
      fee: 300,
      prize: 25000,
      capacity: 150,
      deadlineOffsetDays: 11,
      startOffsetDays: 18,
      durationHours: 5,
      status: "PUBLISHED",
      rulebookUrl: "https://example.edu/rulebooks/sust-pharma.pdf",
      registrationUrl: null,
      rejectionReason: null,
      submittedOffsetHours: -52,
    },
    {
      id: "seed-event-07",
      title: "DU Literary Translation & Rhetoric Workshop",
      description: "Practical workshop on translating Bengali contemporary prose and poetry into English.",
      guidelines: "Submit one 500-word sample translation during registration.",
      eligibility: "Open to English and Humanities undergraduates and postgraduates.",
      eventType: "WORKSHOP",
      mode: "ONLINE",
      venue: null,
      onlineLink: "https://meet.example.edu/du-english-workshop",
      uni: "DU",
      dept: "ENGLISH",
      fee: 0,
      prize: 15000,
      capacity: 100,
      deadlineOffsetDays: 13,
      startOffsetDays: 20,
      durationHours: 3,
      status: "PUBLISHED",
      rulebookUrl: "https://example.edu/rulebooks/du-translation.pdf",
      registrationUrl: null,
      rejectionReason: null,
      submittedOffsetHours: -48,
    },
    {
      id: "seed-event-08",
      title: "DIU Cybersecurity Capture The Flag (CTF)",
      description: "Jeopardy-style CTF featuring web exploitation, cryptography, forensics, and reverse engineering.",
      guidelines: "No automated scanners against platform infrastructure. Teams up to 4.",
      eligibility: "All university students.",
      eventType: "COMPETITION",
      mode: "ONLINE",
      venue: null,
      onlineLink: "https://ctf.example.edu/diu-2026",
      uni: "DIU",
      dept: "CSE",
      fee: 200,
      prize: 50000,
      capacity: 300,
      deadlineOffsetDays: 15,
      startOffsetDays: 21,
      durationHours: 12,
      status: "PUBLISHED",
      rulebookUrl: "https://example.edu/rulebooks/diu-ctf.pdf",
      registrationUrl: null,
      rejectionReason: null,
      submittedOffsetHours: -44,
    },
    {
      id: "seed-event-09",
      title: "BUET Robotics & Autonomous Rover Challenge",
      description: "Design and race autonomous line-following and obstacle-avoidance rovers on an indoor track.",
      guidelines: "Maximum chassis size 30cm x 30cm. Battery voltage capped at 12V.",
      eligibility: "EEE, ME, and CSE undergraduate teams.",
      eventType: "COMPETITION",
      mode: "OFFLINE",
      venue: "BUET ECE Building Plaza, Dhaka",
      onlineLink: null,
      uni: "BUET",
      dept: "EEE",
      fee: 1200,
      prize: 90000,
      capacity: 60,
      deadlineOffsetDays: 16,
      startOffsetDays: 25,
      durationHours: 8,
      status: "PUBLISHED",
      rulebookUrl: "https://example.edu/rulebooks/buet-rover.pdf",
      registrationUrl: null,
      rejectionReason: null,
      submittedOffsetHours: -40,
    },
    {
      id: "seed-event-10",
      title: "NSU Startup Pitch & Product Hackathon",
      description: "48-hour weekend buildathon turning campus sustainability ideas into working MVPs.",
      guidelines: "Pitch deck max 7 slides plus live product demo.",
      eligibility: "Cross-disciplinary teams welcome (BBA, CSE, EEE).",
      eventType: "HACKATHON",
      mode: "OFFLINE",
      venue: "NSU Plaza & Auditorium, Bashundhara",
      onlineLink: null,
      uni: "NSU",
      dept: "BBA",
      fee: 400,
      prize: 80000,
      capacity: 100,
      deadlineOffsetDays: 18,
      startOffsetDays: 28,
      durationHours: 36,
      status: "PUBLISHED",
      rulebookUrl: "https://example.edu/rulebooks/nsu-pitch.pdf",
      registrationUrl: null,
      rejectionReason: null,
      submittedOffsetHours: -36,
    },
    // 2 already-past PUBLISHED events
    {
      id: "seed-event-11",
      title: "BRACU Cloud Native & Kubernetes Bootcamp",
      description: "Past intensive workshop covering containers, pods, ingress, and observability.",
      guidelines: "Completed session; materials archived for participants.",
      eligibility: "CSE and Software Engineering students.",
      eventType: "WORKSHOP",
      mode: "ONLINE",
      venue: null,
      onlineLink: "https://meet.example.edu/bracu-k8s",
      uni: "BRACU",
      dept: "CSE",
      fee: 0,
      prize: 0,
      capacity: 180,
      deadlineOffsetDays: -10,
      startOffsetDays: -7,
      durationHours: 4,
      status: "PUBLISHED",
      rulebookUrl: "https://example.edu/rulebooks/bracu-k8s.pdf",
      registrationUrl: null,
      rejectionReason: null,
      submittedOffsetHours: -240,
    },
    {
      id: "seed-event-12",
      title: "SUST National Parliamentary Debate & Seminar",
      description: "Past inter-varsity debate seminar on public policy and higher education reform.",
      guidelines: "British Parliamentary format.",
      eligibility: "All university debaters.",
      eventType: "SEMINAR",
      mode: "OFFLINE",
      venue: "SUST Central Auditorium, Sylhet",
      onlineLink: null,
      uni: "SUST",
      dept: "ENGLISH",
      fee: 350,
      prize: 30000,
      capacity: 64,
      deadlineOffsetDays: -5,
      startOffsetDays: -3,
      durationHours: 6,
      status: "PUBLISHED",
      rulebookUrl: "https://example.edu/rulebooks/sust-debate.pdf",
      registrationUrl: null,
      rejectionReason: null,
      submittedOffsetHours: -180,
    },
    // 3 PENDING_APPROVAL (oldest first in admin queue)
    {
      id: "seed-event-13",
      title: "DIU Full-Stack Web Engineering Bootcamp",
      description: "Weekend hands-on workshop building accessible Next.js and SQL applications.",
      guidelines: "Bring a laptop with Node.js 20+ installed.",
      eligibility: "BSc CSE & SWE students.",
      eventType: "WORKSHOP",
      mode: "OFFLINE",
      venue: "DIU Knowledge Tower Lab 4",
      onlineLink: null,
      uni: "DIU",
      dept: "CSE",
      fee: 0,
      prize: 0,
      capacity: 70,
      deadlineOffsetDays: 8,
      startOffsetDays: 13,
      durationHours: 5,
      status: "PENDING_APPROVAL",
      rulebookUrl: "https://example.edu/rulebooks/diu-web.pdf",
      registrationUrl: null,
      rejectionReason: null,
      submittedOffsetHours: -30,
    },
    {
      id: "seed-event-14",
      title: "DU Corporate Finance Modeling Challenge",
      description: "Three-stage financial modeling and valuation competition.",
      guidelines: "Excel models must include sensitivity analysis.",
      eligibility: "BBA & Finance majors.",
      eventType: "COMPETITION",
      mode: "ONLINE",
      venue: null,
      onlineLink: "https://meet.example.edu/du-finance",
      uni: "DU",
      dept: "BBA",
      fee: 250,
      prize: 35000,
      capacity: 120,
      deadlineOffsetDays: 10,
      startOffsetDays: 16,
      durationHours: 4,
      status: "PENDING_APPROVAL",
      rulebookUrl: "https://example.edu/rulebooks/du-finance.pdf",
      registrationUrl: null,
      rejectionReason: null,
      submittedOffsetHours: -18,
    },
    {
      id: "seed-event-15",
      title: "BUET Green Energy & Power Systems Seminar",
      description: "Keynote seminar on solar microgrids and grid resilience in Bangladesh.",
      guidelines: "Open to all engineering attendees.",
      eligibility: "EEE and Mechanical Engineering students.",
      eventType: "SEMINAR",
      mode: "OFFLINE",
      venue: "BUET Council Building Seminar Room",
      onlineLink: null,
      uni: "BUET",
      dept: "EEE",
      fee: 0,
      prize: 0,
      capacity: 140,
      deadlineOffsetDays: 12,
      startOffsetDays: 17,
      durationHours: 3,
      status: "PENDING_APPROVAL",
      rulebookUrl: "https://example.edu/rulebooks/buet-energy.pdf",
      registrationUrl: null,
      rejectionReason: null,
      submittedOffsetHours: -6,
    },
    // 1 REJECTED with clear reason
    {
      id: "seed-event-16",
      title: "NSU Late-Night Gaming & App Jam",
      description: "Experimental weekend game development jam.",
      guidelines: "Bring your own hardware.",
      eligibility: "All students",
      eventType: "HACKATHON",
      mode: "OFFLINE",
      venue: "NSU Lobby",
      onlineLink: null,
      uni: "NSU",
      dept: "CSE",
      fee: 500,
      prize: 20000,
      capacity: 40,
      deadlineOffsetDays: 14,
      startOffsetDays: 22,
      durationHours: 12,
      status: "REJECTED",
      rulebookUrl: "https://example.edu/rulebooks/nsu-jam.pdf",
      registrationUrl: null,
      rejectionReason:
        "Please specify exact room clearance and judging rubric in the guidelines before resubmitting.",
      submittedOffsetHours: -40,
    },
    // 1 DRAFT
    {
      id: "seed-event-17",
      title: "BRACU Bioinformatics & Genomics Workshop",
      description: "Draft outline for an upcoming bioinformatics pipeline workshop.",
      guidelines: "Python basics recommended.",
      eligibility: "Pharmacy and CSE students.",
      eventType: "WORKSHOP",
      mode: "ONLINE",
      venue: null,
      onlineLink: "https://meet.example.edu/bracu-bio",
      uni: "BRACU",
      dept: "PHARMACY",
      fee: 0,
      prize: 0,
      capacity: 80,
      deadlineOffsetDays: 20,
      startOffsetDays: 27,
      durationHours: 4,
      status: "DRAFT",
      rulebookUrl: "https://example.edu/rulebooks/bracu-bio.pdf",
      registrationUrl: null,
      rejectionReason: null,
      submittedOffsetHours: null,
    },
    // 1 CANCELLED
    {
      id: "seed-event-18",
      title: "SUST Autumn Legal Aid Clinic Seminar",
      description: "Cancelled campus legal awareness seminar due to semester exam rescheduling.",
      guidelines: "Session postponed until next semester.",
      eligibility: "Law students.",
      eventType: "SEMINAR",
      mode: "OFFLINE",
      venue: "SUST Mini Auditorium",
      onlineLink: null,
      uni: "SUST",
      dept: "LAW",
      fee: 0,
      prize: 0,
      capacity: 90,
      deadlineOffsetDays: 7,
      startOffsetDays: 11,
      durationHours: 3,
      status: "CANCELLED",
      rulebookUrl: "https://example.edu/rulebooks/sust-legal.pdf",
      registrationUrl: null,
      rejectionReason: null,
      submittedOffsetHours: -96,
    },
  ] as const;

  for (const ev of eventsData) {
    const registrationDeadline = new Date(now + ev.deadlineOffsetDays * day);
    const eventStart = new Date(now + ev.startOffsetDays * day);
    const eventEnd = new Date(eventStart.getTime() + ev.durationHours * hour);
    const submittedAt =
      ev.submittedOffsetHours !== null
        ? new Date(now + ev.submittedOffsetHours * hour)
        : null;
    const isReviewed =
      ev.status === "PUBLISHED" ||
      ev.status === "REJECTED" ||
      ev.status === "CANCELLED";

    await prisma.event.upsert({
      where: { id: ev.id },
      update: {
        organizerId: organizer1Id,
        hostUniversityId: uniMap.get(ev.uni)!,
        departmentId: deptMap.get(ev.dept)!,
        title: ev.title,
        description: ev.description,
        guidelines: ev.guidelines,
        eligibility: ev.eligibility,
        eventType: ev.eventType,
        mode: ev.mode,
        venue: ev.venue,
        onlineLink: ev.onlineLink,
        registrationFee: ev.fee,
        prizePool: ev.prize,
        capacity: ev.capacity,
        registrationUrl: ev.registrationUrl,
        rulebookUrl: ev.rulebookUrl,
        registrationDeadline,
        eventStart,
        eventEnd,
        status: ev.status,
        rejectionReason: ev.rejectionReason,
        submittedAt,
        reviewedById: isReviewed ? admin1Id : null,
        reviewedAt: isReviewed ? new Date(now - 12 * hour) : null,
      },
      create: {
        id: ev.id,
        organizerId: organizer1Id,
        hostUniversityId: uniMap.get(ev.uni)!,
        departmentId: deptMap.get(ev.dept)!,
        title: ev.title,
        description: ev.description,
        guidelines: ev.guidelines,
        eligibility: ev.eligibility,
        eventType: ev.eventType,
        mode: ev.mode,
        venue: ev.venue,
        onlineLink: ev.onlineLink,
        registrationFee: ev.fee,
        prizePool: ev.prize,
        capacity: ev.capacity,
        registrationUrl: ev.registrationUrl,
        rulebookUrl: ev.rulebookUrl,
        registrationDeadline,
        eventStart,
        eventEnd,
        status: ev.status,
        rejectionReason: ev.rejectionReason,
        submittedAt,
        reviewedById: isReviewed ? admin1Id : null,
        reviewedAt: isReviewed ? new Date(now - 12 * hour) : null,
      },
    });
  }

  // Seed registrations for student1 so "My registrations" is populated
  for (const eventId of ["seed-event-01", "seed-event-02", "seed-event-04"]) {
    await prisma.registration.upsert({
      where: {
        eventId_userId: { eventId, userId: student1Id },
      },
      update: {},
      create: {
        eventId,
        userId: student1Id,
      },
    });
  }

  // Seed 5 threads + 14 replies across CSE, BBA, EEE (including DIU, DU, NSU cross-university CSE conversation, 1 HIDDEN, 1 reported)
  const cseId = deptMap.get("CSE")!;
  const bbaId = deptMap.get("BBA")!;
  const eeeId = deptMap.get("EEE")!;

  const threads = [
    {
      id: "seed-thread-cse-1",
      departmentId: cseId,
      authorId: student1Id, // DIU CSE
      title: "Looking for BUET AI Hackathon teammates (DIU / DU / NSU)",
      body: "Hey everyone! I am from DIU CSE focusing on backend and data pipelines. Would love to team up with students from DU, BUET, or NSU for the upcoming AI hackathon.",
      createdAt: new Date(now - 24 * hour),
    },
    {
      id: "seed-thread-cse-2",
      departmentId: cseId,
      authorId: student2Id, // DU CSE
      title: "ICPC Practice Resources & Dynamic Programming Study Group",
      body: "Sharing our weekly problem list for graph theory and DP ahead of the DIU contest. Drop your favorite practice sets below.",
      createdAt: new Date(now - 18 * hour),
    },
    {
      id: "seed-thread-bba-1",
      departmentId: bbaId,
      authorId: student3Id, // NSU BBA
      title: "FinTech Case Competition: Deck structure tips",
      body: "For anyone joining the DU FinTech Case Championship, how are you sizing TAM/SAM for mobile financial services in Bangladesh?",
      createdAt: new Date(now - 14 * hour),
    },
    {
      id: "seed-thread-eee-1",
      departmentId: eeeId,
      authorId: admin1Id, // Admin posting across channels
      title: "Hardware Safety & LiPo Battery Rules for BUET Rover Challenge",
      body: "Reminder for all EEE and robotics teams: please review the 12V battery cap and fuse requirements before arriving at the track.",
      createdAt: new Date(now - 10 * hour),
    },
    {
      id: "seed-thread-cse-3",
      departmentId: cseId,
      authorId: organizer1Id, // BUET CSE organizer
      title: "Rulebook Q&A for BUET National AI Hackathon",
      body: "Ask any eligibility, dataset, or hardware rules questions for the BUET hackathon here.",
      createdAt: new Date(now - 6 * hour),
    },
  ] as const;

  for (const t of threads) {
    await prisma.departmentMessage.upsert({
      where: { id: t.id },
      update: {
        departmentId: t.departmentId,
        authorId: t.authorId,
        parentId: null,
        title: t.title,
        body: t.body,
        status: "VISIBLE",
        createdAt: t.createdAt,
      },
      create: {
        id: t.id,
        departmentId: t.departmentId,
        authorId: t.authorId,
        parentId: null,
        title: t.title,
        body: t.body,
        status: "VISIBLE",
        createdAt: t.createdAt,
      },
    });
  }

  const replies = [
    {
      id: "seed-reply-01",
      departmentId: cseId,
      authorId: student2Id, // DU CSE
      parentId: "seed-thread-cse-1",
      body: "Count me in! I am doing my Master's in CSE at DU and working on NLP evaluation.",
      status: "VISIBLE",
      hiddenById: null,
      hiddenReason: null,
      createdAt: new Date(now - 22 * hour),
    },
    {
      id: "seed-reply-02",
      departmentId: cseId,
      authorId: studentNsuCseId, // NSU CSE
      parentId: "seed-thread-cse-1",
      body: "NSU CSE here! I can cover React frontend and UI accessibility testing.",
      status: "VISIBLE",
      hiddenById: null,
      hiddenReason: null,
      createdAt: new Date(now - 20 * hour),
    },
    {
      id: "seed-reply-03",
      departmentId: cseId,
      authorId: organizer1Id, // BUET CSE
      parentId: "seed-thread-cse-1",
      body: "Cross-university teams are explicitly encouraged under the official rulebook!",
      status: "VISIBLE",
      hiddenById: null,
      hiddenReason: null,
      createdAt: new Date(now - 19 * hour),
    },
    {
      id: "seed-reply-04",
      departmentId: cseId,
      authorId: student1Id,
      parentId: "seed-thread-cse-1",
      body: "Awesome! That gives us DIU + DU + NSU on one team. Let's sync tonight.",
      status: "VISIBLE",
      hiddenById: null,
      hiddenReason: null,
      createdAt: new Date(now - 17 * hour),
    },
    {
      id: "seed-reply-05",
      departmentId: cseId,
      authorId: studentNsuCseId,
      parentId: "seed-thread-cse-2",
      body: "CSES Problem Set DP section and AtCoder Educational DP Contest are my go-to warmups.",
      status: "VISIBLE",
      hiddenById: null,
      hiddenReason: null,
      createdAt: new Date(now - 16 * hour),
    },
    {
      id: "seed-reply-06",
      departmentId: cseId,
      authorId: student1Id,
      parentId: "seed-thread-cse-2",
      body: "Agreed! Also check segment tree lazy propagation drills before regionals.",
      status: "VISIBLE",
      hiddenById: null,
      hiddenReason: null,
      createdAt: new Date(now - 15 * hour),
    },
    {
      id: "seed-reply-07",
      departmentId: cseId,
      authorId: student2Id,
      parentId: "seed-thread-cse-2",
      body: "I will add a curated 15-problem tree DP list to this thread tomorrow.",
      status: "VISIBLE",
      hiddenById: null,
      hiddenReason: null,
      createdAt: new Date(now - 13 * hour),
    },
    {
      id: "seed-reply-08",
      departmentId: cseId,
      authorId: studentNsuCseId,
      parentId: "seed-thread-cse-2",
      body: "Unrelated spam promo link: buy cheap exam dumps here!",
      status: "HIDDEN",
      hiddenById: admin1Id,
      hiddenReason: "Commercial spam and academic dishonesty solicitation.",
      createdAt: new Date(now - 12 * hour),
    },
    {
      id: "seed-reply-09",
      departmentId: bbaId,
      authorId: admin1Id,
      parentId: "seed-thread-bba-1",
      body: "Use Bangladesh Bank quarterly MFS statistics for reliable top-down market sizing.",
      status: "VISIBLE",
      hiddenById: null,
      hiddenReason: null,
      createdAt: new Date(now - 11 * hour),
    },
    {
      id: "seed-reply-10",
      departmentId: bbaId,
      authorId: student3Id,
      parentId: "seed-thread-bba-1",
      body: "Thanks! Combining that with merchant fee sensitivity makes the unit economics clear.",
      status: "VISIBLE",
      hiddenById: null,
      hiddenReason: null,
      createdAt: new Date(now - 9 * hour),
    },
    {
      id: "seed-reply-11",
      departmentId: eeeId,
      authorId: organizer1Id,
      parentId: "seed-thread-eee-1",
      body: "We will also inspect kill-switch wiring during morning check-in at BUET ECE Plaza.",
      status: "VISIBLE",
      hiddenById: null,
      hiddenReason: null,
      createdAt: new Date(now - 8 * hour),
    },
    {
      id: "seed-reply-12",
      departmentId: eeeId,
      authorId: admin1Id,
      parentId: "seed-thread-eee-1",
      body: "Make sure all exposed LiPo terminals are insulated with heat-shrink tubing.",
      status: "VISIBLE",
      hiddenById: null,
      hiddenReason: null,
      createdAt: new Date(now - 7 * hour),
    },
    {
      id: "seed-reply-13",
      departmentId: cseId,
      authorId: student1Id,
      parentId: "seed-thread-cse-3",
      body: "Are pretrained open-weight vision models allowed as long as fine-tuning is done during the event?",
      status: "VISIBLE",
      hiddenById: null,
      hiddenReason: null,
      createdAt: new Date(now - 4 * hour),
    },
    {
      id: "seed-reply-14",
      departmentId: cseId,
      authorId: organizer1Id,
      parentId: "seed-thread-cse-3",
      body: "Yes! Open-weight base models are permitted as long as your application code and fine-tuning happen during the 24 hours.",
      status: "VISIBLE",
      hiddenById: null,
      hiddenReason: null,
      createdAt: new Date(now - 2 * hour),
    },
  ] as const;

  for (const r of replies) {
    await prisma.departmentMessage.upsert({
      where: { id: r.id },
      update: {
        departmentId: r.departmentId,
        authorId: r.authorId,
        parentId: r.parentId,
        title: null,
        body: r.body,
        status: r.status,
        hiddenById: r.hiddenById,
        hiddenReason: r.hiddenReason,
        createdAt: r.createdAt,
      },
      create: {
        id: r.id,
        departmentId: r.departmentId,
        authorId: r.authorId,
        parentId: r.parentId,
        title: null,
        body: r.body,
        status: r.status,
        hiddenById: r.hiddenById,
        hiddenReason: r.hiddenReason,
        createdAt: r.createdAt,
      },
    });
  }

  // Seed 1 reported visible message for Admin Console Message Moderation queue
  await prisma.messageReport.upsert({
    where: {
      messageId_reporterId: {
        messageId: "seed-reply-06",
        reporterId: student2Id,
      },
    },
    update: { reason: "Needs moderator verification on external resource policy" },
    create: {
      messageId: "seed-reply-06",
      reporterId: student2Id,
      reason: "Needs moderator verification on external resource policy",
    },
  });

  console.info(
    `Seeded ${UNIVERSITIES.length} universities, ${DEPARTMENTS.length} departments, ${accounts.length} demo accounts, ${eventsData.length} events, ${threads.length} threads, and ${replies.length} replies.`
  );
}

const isDirectRun =
  typeof process.argv[1] === "string" &&
  process.argv[1].replace(/\\/g, "/").endsWith("prisma/seed.ts");

if (isDirectRun) {
  runSeed()
    .catch((err) => {
      console.error("Seed failed:", err);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
