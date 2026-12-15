const { listQuery } = require('../../utils/pagination');

const matchJobSchema = listQuery();
const matchCandidatesSchema = listQuery();

module.exports = { matchJobSchema, matchCandidatesSchema };
