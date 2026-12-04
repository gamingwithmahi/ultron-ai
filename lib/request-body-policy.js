"use strict";

const DEFAULT_JSON_LIMIT = "32kb";
const CODING_PROPOSAL_JSON_LIMIT = "160kb";
const CODING_PROPOSAL_PATH = "/api/coding-agent/proposals";

function isLargeCodingProposalRequest(method, path) {
  const normalizedPath = String(path || "").replace(/\\/+$/, "") || "/";
  return String(method || "").toUpperCase() === "POST" && normalizedPath === CODING_PROPOSAL_PATH;
}

module.exports = {
  DEFAULT_JSON_LIMIT,
  CODING_PROPOSAL_JSON_LIMIT,
  CODING_PROPOSAL_PATH,
  isLargeCodingProposalRequest
};
