/**
 * OpenAPI 3.0 description of the InternLoom API, served at /api/docs (UI) and
 * /api/docs.json (raw). Hand-maintained: update it when a route changes.
 */
const ref = (name) => ({ $ref: `#/components/schemas/${name}` });
const json = (schema) => ({ 'application/json': { schema } });
const body = (schema) => ({ required: true, content: json(schema) });
const ok = (description = 'OK') => ({ description, content: json(ref('Envelope')) });
const err = (description) => ({ description, content: json(ref('Error')) });

const idParam = (name = 'id') => ({ name, in: 'path', required: true, schema: { type: 'string', format: 'uuid' } });
const pageParams = [
  { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
  { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 } },
];
const q = (name, schema) => ({ name, in: 'query', schema });

/** Build one operation. `auth: false` marks a public endpoint. */
const op = (tag, summary, { auth = true, params, requestBody, responses = {} } = {}) => ({
  tags: [tag],
  summary,
  ...(auth ? {} : { security: [] }),
  ...(params ? { parameters: params } : {}),
  ...(requestBody ? { requestBody } : {}),
  responses: {
    200: ok(),
    ...(auth ? { 401: err('Missing, invalid or expired token') } : {}),
    400: err('Validation failed or rule violated'),
    ...responses,
  },
});

const STATUS_APP = ['UNDER_REVIEW', 'SHORTLISTED', 'ACCEPTED', 'REJECTED'];

module.exports = {
  openapi: '3.0.3',
  info: {
    title: 'InternLoom API',
    version: '1.1.0',
    description: 'Internship hiring platform: students, companies, jobs, weighted matching, applications, notifications. Every response uses the envelope { success, message, data, meta? }.',
  },
  servers: [{ url: '/api' }],
  security: [{ bearerAuth: [] }],
  tags: ['Auth', 'Students', 'Companies', 'Jobs', 'Matching', 'Applications', 'Notifications', 'Dashboard', 'System']
    .map((name) => ({ name })),
  components: {
    securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
    schemas: {
      Envelope: {
        type: 'object',
        properties: {
          success: { type: 'boolean' },
          message: { type: 'string' },
          data: {},
          meta: {
            type: 'object',
            properties: {
              page: { type: 'integer' }, limit: { type: 'integer' }, total: { type: 'integer' }, totalPages: { type: 'integer' },
            },
          },
        },
      },
      Error: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: false },
          message: { type: 'string' },
          errors: { type: 'array', items: { type: 'object', properties: { field: { type: 'string' }, message: { type: 'string' } } } },
        },
      },
      Register: {
        type: 'object',
        required: ['email', 'password', 'role', 'name'],
        properties: {
          email: { type: 'string', format: 'email' },
          password: { type: 'string', minLength: 8, description: 'Needs an uppercase letter, a lowercase letter and a digit' },
          role: { type: 'string', enum: ['STUDENT', 'COMPANY'] },
          name: { type: 'string', minLength: 2 },
        },
      },
      Job: {
        type: 'object',
        required: ['title', 'description', 'skillsRequired'],
        properties: {
          title: { type: 'string' },
          description: { type: 'string' },
          requirements: { type: 'string', nullable: true },
          skillsRequired: { type: 'array', items: { type: 'string' } },
          experienceLevel: { type: 'string', enum: ['INTERN', 'JUNIOR', 'MID', 'SENIOR'], nullable: true },
          location: { type: 'string', nullable: true },
          isRemote: { type: 'boolean' },
          stipend: { type: 'number', nullable: true },
          deadline: { type: 'string', format: 'date-time', nullable: true },
          maxApplicants: { type: 'integer', nullable: true },
          status: { type: 'string', enum: ['DRAFT', 'ACTIVE'] },
        },
      },
      StudentProfile: {
        type: 'object',
        properties: {
          name: { type: 'string' }, college: { type: 'string' }, branch: { type: 'string' },
          graduationYear: { type: 'integer' }, cgpa: { type: 'number', minimum: 0, maximum: 10 },
          skills: { type: 'array', items: { type: 'string' } }, resumeUrl: { type: 'string', format: 'uri' },
          bio: { type: 'string' }, location: { type: 'string' },
          preferences: {
            type: 'object',
            properties: {
              preferredLocations: { type: 'array', items: { type: 'string' } },
              minStipend: { type: 'number' }, remoteOnly: { type: 'boolean' },
              preferredIndustries: { type: 'array', items: { type: 'string' } },
            },
          },
        },
      },
      CompanyProfile: {
        type: 'object',
        properties: {
          name: { type: 'string' }, industry: { type: 'string' }, website: { type: 'string', format: 'uri' },
          location: { type: 'string' }, description: { type: 'string' }, logoUrl: { type: 'string', format: 'uri' },
          size: { type: 'string', enum: ['STARTUP', 'SMALL', 'MEDIUM', 'LARGE', 'ENTERPRISE'] }, foundedYear: { type: 'integer' },
        },
      },
    },
  },
  paths: {
    '/health': { get: op('System', 'API and database health', { auth: false, responses: { 503: err('Database unavailable') } }) },

    '/auth/register': { post: op('Auth', 'Register a student or company (returns the OTP outside production)', { auth: false, requestBody: body(ref('Register')), responses: { 201: ok('Created'), 409: err('Email taken') } }) },
    '/auth/login': { post: op('Auth', 'Log in; returns access and refresh tokens. Unverified emails get 403 with code EMAIL_NOT_VERIFIED', { auth: false, responses: { 403: err('Email not verified (code: EMAIL_NOT_VERIFIED)') }, requestBody: body({ type: 'object', required: ['email', 'password'], properties: { email: { type: 'string' }, password: { type: 'string' } } }) }) },
    '/auth/verify-otp': { post: op('Auth', 'Verify email with the 6-digit code (5 wrong tries clear it)', { auth: false, requestBody: body({ type: 'object', required: ['email', 'otp'], properties: { email: { type: 'string' }, otp: { type: 'string', pattern: '^\\d{6}$' } } }) }) },
    '/auth/resend-otp': { post: op('Auth', 'Issue a new verification code (same answer whether or not the email exists)', { auth: false, requestBody: body({ type: 'object', required: ['email'], properties: { email: { type: 'string' } } }) }) },
    '/auth/refresh-token': { post: op('Auth', 'Exchange a refresh token for a new token pair', { auth: false, requestBody: body({ type: 'object', required: ['refreshToken'], properties: { refreshToken: { type: 'string' } } }) }) },
    '/auth/logout': { post: op('Auth', 'Invalidate the refresh token') },
    '/auth/me': { get: op('Auth', 'Current user with profile') },

    '/students/me': {
      get: op('Students', 'Own profile with completeness score'),
      put: op('Students', 'Update own profile', { requestBody: body(ref('StudentProfile')) }),
      delete: op('Students', 'Delete own profile (soft delete)'),
    },
    '/students': { get: op('Students', 'List students (companies and admins only)', { params: [...pageParams, q('skills', { type: 'string', description: 'Comma-separated, all must match' }), q('location', { type: 'string' }), q('minCgpa', { type: 'number' }), q('college', { type: 'string' }), q('branch', { type: 'string' })], responses: { 403: err('Students cannot list students') } }) },
    '/students/{id}': { get: op('Students', 'Student by id (students: own profile only)', { params: [idParam()], responses: { 403: err('Not your profile'), 404: err('Not found') } }) },

    '/companies/me': {
      get: op('Companies', 'Own company profile'),
      put: op('Companies', 'Update own company profile', { requestBody: body(ref('CompanyProfile')) }),
      delete: op('Companies', 'Delete company (soft delete; active jobs close)'),
    },
    '/companies': { get: op('Companies', 'List companies', { params: [...pageParams, q('industry', { type: 'string' }), q('location', { type: 'string' }), q('size', { type: 'string' })] }) },
    '/companies/{id}': { get: op('Companies', 'Company with its active jobs', { params: [idParam()], responses: { 404: err('Not found') } }) },

    '/jobs': {
      get: op('Jobs', 'List open jobs (expired listings hidden)', { params: [...pageParams, q('status', { type: 'string', enum: ['ACTIVE', 'CLOSED'], description: 'Drafts are private to their company' }), q('search', { type: 'string' }), q('location', { type: 'string' }), q('isRemote', { type: 'boolean' }), q('experienceLevel', { type: 'string' }), q('minStipend', { type: 'number' })] }),
      post: op('Jobs', 'Create a job (company)', { requestBody: body(ref('Job')), responses: { 201: ok('Created'), 403: err('Companies only') } }),
    },
    '/jobs/my-jobs': { get: op('Jobs', "Company's own jobs, every status", { params: [...pageParams, q('status', { type: 'string' })] }) },
    '/jobs/{id}': {
      get: op('Jobs', 'Job details (drafts: owning company only)', { params: [idParam()], responses: { 404: err('Not found, or a draft you do not own') } }),
      put: op('Jobs', 'Update a job (not when closed; maxApplicants ≥ current applicants)', { params: [idParam()], requestBody: body(ref('Job')) }),
      delete: op('Jobs', 'Delete a draft job', { params: [idParam()] }),
    },
    '/jobs/{id}/status': { patch: op('Jobs', 'Move DRAFT→ACTIVE or ACTIVE→CLOSED (applicants are notified on close)', { params: [idParam()], requestBody: body({ type: 'object', required: ['status'], properties: { status: { type: 'string', enum: ['ACTIVE', 'CLOSED'] } } }) }) },

    '/matching/jobs': { get: op('Matching', 'Open jobs ranked by match score for the student', { params: pageParams }) },
    '/matching/candidates/{jobId}': { get: op('Matching', 'Students ranked by match score for a job', { params: [idParam('jobId'), ...pageParams] }) },

    '/applications/jobs/{jobId}/apply': { post: op('Applications', 'Apply to an active job', { params: [idParam('jobId')], requestBody: body({ type: 'object', properties: { coverLetter: { type: 'string', maxLength: 2000 } } }), responses: { 201: ok('Created'), 404: err('Job not found'), 409: err('Already applied') } }) },
    '/applications/my-applications': { get: op('Applications', "Student's applications", { params: [...pageParams, q('status', { type: 'string' })] }) },
    '/applications/{id}/withdraw': { patch: op('Applications', 'Withdraw an application', { params: [idParam()] }) },
    '/applications/jobs/{jobId}': { get: op('Applications', "Applications for a company's job", { params: [idParam('jobId'), ...pageParams, q('status', { type: 'string' })] }) },
    '/applications/{id}/status': { patch: op('Applications', 'Advance an application (SUBMITTED→UNDER_REVIEW→SHORTLISTED→ACCEPTED; REJECTED from any open state)', { params: [idParam()], requestBody: body({ type: 'object', required: ['status'], properties: { status: { type: 'string', enum: STATUS_APP } } }) }) },
    '/applications/bulk/status': { patch: op('Applications', 'Update up to 50 applications; returns per-item success and failure', { requestBody: body({ type: 'object', required: ['applicationIds', 'status'], properties: { applicationIds: { type: 'array', items: { type: 'string', format: 'uuid' }, maxItems: 50 }, status: { type: 'string', enum: STATUS_APP } } }) }) },
    '/applications/{id}': { get: op('Applications', 'One application (owner student or owning company)', { params: [idParam()] }) },

    '/notifications': { get: op('Notifications', 'Own notifications with unread count', { params: [...pageParams, q('type', { type: 'string' }), q('isRead', { type: 'boolean' })] }) },
    '/notifications/{id}/read': { patch: op('Notifications', 'Mark one as read', { params: [idParam()] }) },
    '/notifications/bulk/read': { patch: op('Notifications', 'Mark several as read', { requestBody: body({ type: 'object', required: ['notificationIds'], properties: { notificationIds: { type: 'array', items: { type: 'string', format: 'uuid' } } } }) }) },
    '/notifications/read-all': { patch: op('Notifications', 'Mark all as read') },

    '/dashboard/stats': { get: op('Dashboard', 'Platform overview plus figures for the caller (me)') },
  },
};
