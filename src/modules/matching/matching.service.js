const prisma = require('../../config/database');
const ApiError = require('../../utils/ApiError');
const { computeCompleteness } = require('../student/student.service');
const { openJobWhere } = require('../../utils/jobFilters');

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * MATCHING ENGINE — Weighted Scoring Algorithm
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Computes a match score (0–100) between a student and a job.
 *
 * FORMULA:
 *   score = w_skills × S_skills
 *         + w_location × S_location
 *         + w_experience × S_experience
 *         + w_preferences × S_preferences
 *         + w_cgpa × S_cgpa
 *
 * WEIGHTS (sum = 1.0):
 *   Skills Match:      0.40 (most important — core matching field)
 *   Location Match:    0.15
 *   Experience Match:  0.15
 *   Preferences Match: 0.15
 *   CGPA Bonus:        0.15
 *
 * SKILL SCORING (Jaccard Similarity):
 *   S_skills = |studentSkills ∩ jobSkills| / |jobSkills|
 *   This is recall-based: what fraction of required skills does the student have?
 *
 * LOCATION SCORING:
 *   S_location = 1.0 if exact match or job is remote
 *                0.5 if student prefers remote and job is remote
 *                0.0 otherwise
 *
 * EXPERIENCE SCORING:
 *   Based on graduation year proximity to experience level expectations.
 *   INTERN → current students, JUNIOR → 0-2 yrs, MID → 2-5, SENIOR → 5+
 *
 * PREFERENCES SCORING:
 *   S_preferences = matches on stipend threshold + preferred industries
 *
 * CGPA SCORING:
 *   S_cgpa = min(student.cgpa / 10, 1.0) — normalized 0-10 scale
 *
 * ═══════════════════════════════════════════════════════════════════════════
 */

const WEIGHTS = {
  skills: 0.40,
  location: 0.15,
  experience: 0.15,
  preferences: 0.15,
  cgpa: 0.15,
};

/**
 * Compute skill match score using recall (fraction of required skills met).
 */
const computeSkillScore = (studentSkills, jobSkills) => {
  if (!jobSkills.length) return 1.0;
  const studentSet = new Set(studentSkills.map((s) => s.toLowerCase().trim()));
  const matched = jobSkills.filter((s) => studentSet.has(s.toLowerCase().trim()));
  return matched.length / jobSkills.length;
};

/**
 * Compute location match score.
 */
const computeLocationScore = (studentLocation, studentPrefs, jobLocation, jobIsRemote) => {
  if (jobIsRemote) return 1.0;
  if (!studentLocation || !jobLocation) return 0.5;
  if (studentLocation.toLowerCase().trim() === jobLocation.toLowerCase().trim()) return 1.0;

  // Check if job location is in student's preferred locations
  const preferredLocations = (studentPrefs.preferredLocations || []).map((l) => l.toLowerCase().trim());
  if (preferredLocations.includes(jobLocation.toLowerCase().trim())) return 0.8;

  return 0.0;
};

/**
 * Compute experience level match score.
 */
const computeExperienceScore = (graduationYear, experienceLevel) => {
  if (!experienceLevel || !graduationYear) return 0.5;

  const currentYear = new Date().getFullYear();
  const yearsOut = currentYear - graduationYear;

  const expectedRange = {
    INTERN: [-4, 0],   // Still in college
    JUNIOR: [0, 2],
    MID: [2, 5],
    SENIOR: [5, 20],
  };

  const range = expectedRange[experienceLevel];
  if (!range) return 0.5;

  if (yearsOut >= range[0] && yearsOut <= range[1]) return 1.0;
  if (yearsOut < range[0]) return Math.max(0, 1 - (range[0] - yearsOut) * 0.2);
  return Math.max(0, 1 - (yearsOut - range[1]) * 0.15);
};

/**
 * Compute preferences match score.
 */
const computePreferencesScore = (studentPrefs, job) => {
  let score = 0.5; // Base score

  // Stipend preference
  if (studentPrefs.minStipend && job.stipend) {
    score += job.stipend >= studentPrefs.minStipend ? 0.25 : -0.1;
  }

  // Remote preference
  if (studentPrefs.remoteOnly && job.isRemote) score += 0.25;
  if (studentPrefs.remoteOnly && !job.isRemote) score -= 0.25;

  return Math.max(0, Math.min(1, score));
};

/**
 * Compute CGPA score (normalized).
 */
const computeCgpaScore = (cgpa) => {
  if (cgpa === null || cgpa === undefined) return 0.5;
  return Math.min(cgpa / 10, 1.0);
};

/**
 * Compute full match score between a student and a job with explanation.
 */
const computeMatchScore = (student, job) => {
  const studentSkills = typeof student.skills === 'string' ? JSON.parse(student.skills) : student.skills;
  const jobSkills = typeof job.skillsRequired === 'string' ? JSON.parse(job.skillsRequired) : job.skillsRequired;
  const studentPrefs = typeof student.preferences === 'string' ? JSON.parse(student.preferences) : student.preferences;

  const skillScore = computeSkillScore(studentSkills, jobSkills);
  const locationScore = computeLocationScore(student.location, studentPrefs, job.location, job.isRemote);
  const experienceScore = computeExperienceScore(student.graduationYear, job.experienceLevel);
  const preferencesScore = computePreferencesScore(studentPrefs, job);
  const cgpaScore = computeCgpaScore(student.cgpa);

  const totalScore = Math.round(
    (WEIGHTS.skills * skillScore +
      WEIGHTS.location * locationScore +
      WEIGHTS.experience * experienceScore +
      WEIGHTS.preferences * preferencesScore +
      WEIGHTS.cgpa * cgpaScore) * 100
  );

  // Build skill overlap details
  const studentSet = new Set(studentSkills.map((s) => s.toLowerCase().trim()));
  const matchedSkills = jobSkills.filter((s) => studentSet.has(s.toLowerCase().trim()));
  const missingSkills = jobSkills.filter((s) => !studentSet.has(s.toLowerCase().trim()));

  return {
    totalScore: Math.min(100, Math.max(0, totalScore)),
    breakdown: {
      skills: { score: Math.round(skillScore * 100), weight: WEIGHTS.skills, matchedSkills, missingSkills },
      location: { score: Math.round(locationScore * 100), weight: WEIGHTS.location },
      experience: { score: Math.round(experienceScore * 100), weight: WEIGHTS.experience },
      preferences: { score: Math.round(preferencesScore * 100), weight: WEIGHTS.preferences },
      cgpa: { score: Math.round(cgpaScore * 100), weight: WEIGHTS.cgpa },
    },
  };
};

/**
 * Match jobs for a student — returns active jobs ranked by match score.
 */
const matchJobsForStudent = async (userId, { page = 1, limit = 20 }) => {
  const student = await prisma.student.findUnique({ where: { userId } });
  if (!student || student.deletedAt) throw ApiError.notFound('Student profile not found');

  // Open jobs only: ACTIVE, not deleted, deadline not passed
  const jobs = await prisma.job.findMany({
    where: openJobWhere(),
    include: {
      company: { select: { id: true, name: true, industry: true, location: true, logoUrl: true } },
    },
  });

  // Score each job against the student
  const scored = jobs.map((job) => {
    const match = computeMatchScore(student, job);
    return {
      job: { ...job, skillsRequired: JSON.parse(job.skillsRequired) },
      matchScore: match.totalScore,
      scoreBreakdown: match.breakdown,
    };
  });

  // Sort by score descending
  scored.sort((a, b) => b.matchScore - a.matchScore);

  // Paginate
  const start = (page - 1) * limit;
  const paginated = scored.slice(start, start + limit);

  const completeness = computeCompleteness(student);
  const warning = completeness < 80 
    ? `Warning: Your profile completeness is at ${completeness}%. Complete your profile to get more accurate match scores.`
    : null;

  return { matches: paginated, total: scored.length, page, limit, warning };
};

/**
 * Match candidates for a job — returns students ranked by match score (company view).
 */
const matchCandidatesForJob = async (userId, jobId, { page = 1, limit = 20 }) => {
  // Verify company owns the job
  const company = await prisma.company.findUnique({ where: { userId } });
  if (!company) throw ApiError.notFound('Company profile not found');

  const job = await prisma.job.findUnique({ where: { id: jobId } });
  if (!job || job.deletedAt) throw ApiError.notFound('Job not found');
  if (job.companyId !== company.id) throw ApiError.forbidden('You can only view matches for your own jobs');

  // Every student who has not deleted their profile
  const students = await prisma.student.findMany({ where: { deletedAt: null } });

  // Score each student against the job
  const scored = students.map((student) => {
    const match = computeMatchScore(student, job);
    return {
      student: {
        ...student,
        skills: JSON.parse(student.skills),
        preferences: JSON.parse(student.preferences),
      },
      matchScore: match.totalScore,
      scoreBreakdown: match.breakdown,
    };
  });

  // Sort by score descending
  scored.sort((a, b) => b.matchScore - a.matchScore);

  // Paginate
  const start = (page - 1) * limit;
  const paginated = scored.slice(start, start + limit);

  return { matches: paginated, total: scored.length, page, limit };
};

module.exports = { computeMatchScore, matchJobsForStudent, matchCandidatesForJob, WEIGHTS };
