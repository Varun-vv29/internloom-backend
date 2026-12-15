const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcrypt');

async function seed(prisma) {
  console.log('🌱 Seeding database...');

  // Clear existing data
  await prisma.auditLog.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.application.deleteMany();
  await prisma.job.deleteMany();
  await prisma.student.deleteMany();
  await prisma.company.deleteMany();
  await prisma.user.deleteMany();

  const hashedPassword = await bcrypt.hash('Password123', 12);

  // ─── Students ──────────────────────────────────────────────────────────
  const studentUser1 = await prisma.user.create({
    data: {
      email: 'alice@student.com',
      password: hashedPassword,
      role: 'STUDENT',
      isVerified: true,
    },
  });

  const student1 = await prisma.student.create({
    data: {
      userId: studentUser1.id,
      name: 'Alice Johnson',
      college: 'IIT Delhi',
      branch: 'Computer Science',
      graduationYear: 2026,
      cgpa: 8.5,
      skills: JSON.stringify(['Python', 'React', 'Node.js', 'PostgreSQL', 'Machine Learning']),
      resumeUrl: 'https://resume.example.com/alice',
      bio: 'Full-stack developer with passion for ML',
      location: 'Delhi',
      preferences: JSON.stringify({
        preferredLocations: ['Delhi', 'Bangalore', 'Remote'],
        minStipend: 20000,
        remoteOnly: false,
        preferredIndustries: ['Technology', 'AI'],
      }),
    },
  });

  const studentUser2 = await prisma.user.create({
    data: {
      email: 'bob@student.com',
      password: hashedPassword,
      role: 'STUDENT',
      isVerified: true,
    },
  });

  const student2 = await prisma.student.create({
    data: {
      userId: studentUser2.id,
      name: 'Bob Smith',
      college: 'NIT Trichy',
      branch: 'Electronics',
      graduationYear: 2027,
      cgpa: 7.8,
      skills: JSON.stringify(['Java', 'Spring Boot', 'MySQL', 'Docker']),
      resumeUrl: 'https://resume.example.com/bob',
      bio: 'Backend developer interested in microservices',
      location: 'Chennai',
      preferences: JSON.stringify({
        preferredLocations: ['Chennai', 'Bangalore', 'Hyderabad'],
        minStipend: 15000,
        remoteOnly: false,
        preferredIndustries: ['Technology', 'Finance'],
      }),
    },
  });

  const studentUser3 = await prisma.user.create({
    data: {
      email: 'carol@student.com',
      password: hashedPassword,
      role: 'STUDENT',
      isVerified: true,
    },
  });

  const student3 = await prisma.student.create({
    data: {
      userId: studentUser3.id,
      name: 'Carol Davis',
      college: 'BITS Pilani',
      branch: 'Information Technology',
      graduationYear: 2025,
      cgpa: 9.1,
      skills: JSON.stringify(['Python', 'Django', 'React', 'AWS', 'GraphQL', 'TypeScript']),
      bio: 'Experienced in cloud-native applications',
      location: 'Bangalore',
      preferences: JSON.stringify({
        preferredLocations: ['Bangalore', 'Remote'],
        minStipend: 30000,
        remoteOnly: true,
        preferredIndustries: ['Technology', 'SaaS'],
      }),
    },
  });

  // ─── Companies ─────────────────────────────────────────────────────────
  const companyUser1 = await prisma.user.create({
    data: {
      email: 'hr@techcorp.com',
      password: hashedPassword,
      role: 'COMPANY',
      isVerified: true,
    },
  });

  const company1 = await prisma.company.create({
    data: {
      userId: companyUser1.id,
      name: 'TechCorp Solutions',
      industry: 'Technology',
      website: 'https://techcorp.example.com',
      location: 'Bangalore',
      description: 'Leading tech company building next-gen SaaS products',
      size: 'LARGE',
      foundedYear: 2010,
    },
  });

  const companyUser2 = await prisma.user.create({
    data: {
      email: 'hr@finova.com',
      password: hashedPassword,
      role: 'COMPANY',
      isVerified: true,
    },
  });

  const company2 = await prisma.company.create({
    data: {
      userId: companyUser2.id,
      name: 'Finova Analytics',
      industry: 'Finance',
      website: 'https://finova.example.com',
      location: 'Mumbai',
      description: 'Fintech startup disrupting data analytics',
      size: 'STARTUP',
      foundedYear: 2021,
    },
  });

  // ─── Jobs ──────────────────────────────────────────────────────────────
  const job1 = await prisma.job.create({
    data: {
      companyId: company1.id,
      title: 'Full Stack Developer Intern',
      description: 'Join our engineering team to build scalable web applications using React and Node.js',
      requirements: '2+ personal projects, familiar with Git, strong fundamentals in data structures',
      skillsRequired: JSON.stringify(['React', 'Node.js', 'PostgreSQL', 'Git']),
      experienceLevel: 'INTERN',
      location: 'Bangalore',
      isRemote: false,
      stipend: 25000,
      deadline: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days
      maxApplicants: 50,
      status: 'ACTIVE',
    },
  });

  const job2 = await prisma.job.create({
    data: {
      companyId: company1.id,
      title: 'Machine Learning Engineer Intern',
      description: 'Work on cutting-edge ML models for our recommendation engine',
      requirements: 'Strong math background, familiarity with PyTorch or TensorFlow',
      skillsRequired: JSON.stringify(['Python', 'Machine Learning', 'TensorFlow', 'SQL']),
      experienceLevel: 'INTERN',
      location: 'Bangalore',
      isRemote: true,
      stipend: 30000,
      deadline: new Date(Date.now() + 45 * 24 * 60 * 60 * 1000),
      maxApplicants: 20,
      status: 'ACTIVE',
    },
  });

  const job3 = await prisma.job.create({
    data: {
      companyId: company2.id,
      title: 'Backend Developer Intern',
      description: 'Build robust APIs and microservices for our analytics platform',
      skillsRequired: JSON.stringify(['Java', 'Spring Boot', 'MySQL', 'Docker', 'REST API']),
      experienceLevel: 'INTERN',
      location: 'Mumbai',
      isRemote: false,
      stipend: 20000,
      deadline: new Date(Date.now() + 20 * 24 * 60 * 60 * 1000),
      maxApplicants: 10,
      status: 'ACTIVE',
    },
  });

  const job4 = await prisma.job.create({
    data: {
      companyId: company2.id,
      title: 'Data Science Intern',
      description: 'Analyze financial datasets and build predictive models',
      skillsRequired: JSON.stringify(['Python', 'Pandas', 'SQL', 'Statistics']),
      experienceLevel: 'INTERN',
      location: 'Remote',
      isRemote: true,
      stipend: 18000,
      status: 'DRAFT',
    },
  });

  // ─── Applications ──────────────────────────────────────────────────────
  await prisma.application.create({
    data: {
      studentId: student1.id,
      jobId: job1.id,
      status: 'SUBMITTED',
      coverLetter: 'Excited to join TechCorp! I have strong React and Node.js experience.',
    },
  });
  await prisma.job.update({ where: { id: job1.id }, data: { currentApplicants: { increment: 1 } } });

  await prisma.application.create({
    data: {
      studentId: student1.id,
      jobId: job2.id,
      status: 'UNDER_REVIEW',
      coverLetter: 'ML is my passion and I have published research in NLP.',
    },
  });
  await prisma.job.update({ where: { id: job2.id }, data: { currentApplicants: { increment: 1 } } });

  await prisma.application.create({
    data: {
      studentId: student2.id,
      jobId: job3.id,
      status: 'SHORTLISTED',
    },
  });
  await prisma.job.update({ where: { id: job3.id }, data: { currentApplicants: { increment: 1 } } });

  // ─── Notifications ─────────────────────────────────────────────────────
  await prisma.notification.create({
    data: {
      userId: studentUser1.id,
      type: 'APPLICATION_STATUS',
      title: 'Application Under Review',
      message: 'Your application for "ML Engineer Intern" is now under review',
      metadata: JSON.stringify({ jobId: job2.id }),
    },
  });

  await prisma.notification.create({
    data: {
      userId: studentUser2.id,
      type: 'SHORTLISTED',
      title: 'You\'ve been shortlisted!',
      message: 'You\'ve been shortlisted for "Backend Developer Intern" at Finova Analytics',
      metadata: JSON.stringify({ jobId: job3.id }),
    },
  });

  await prisma.notification.create({
    data: {
      userId: studentUser1.id,
      type: 'NEW_MATCH',
      title: 'New Job Match',
      message: 'A new job matching your profile has been posted: "Full Stack Developer Intern"',
      metadata: JSON.stringify({ jobId: job1.id, matchScore: 85 }),
    },
  });

  console.log('✅ Seed data created successfully!');
  console.log('');
  console.log('Test accounts (password: Password123):');
  console.log('  Students: alice@student.com, bob@student.com, carol@student.com');
  console.log('  Companies: hr@techcorp.com, hr@finova.com');
}

/** Load the demo data only into a database with no users. Returns true when it seeded. */
async function seedIfEmpty(prisma) {
  if ((await prisma.user.count()) > 0) return false;
  await seed(prisma);
  return true;
}

module.exports = { seed, seedIfEmpty };

if (require.main === module) {
  const prisma = new PrismaClient();
  seed(prisma)
    .catch((e) => {
      console.error('❌ Seeding failed:', e);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
