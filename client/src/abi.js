export const electionAbi = [
  'function phase() view returns (uint8)',
  'function candidateCount() view returns (uint256)',
  'function candidateNames(uint256) view returns (string)',
  'function getTally(uint256) view returns (uint256)',
  'event VoteCast(bytes32 indexed tokenId, uint256 candidate)',
];

export const phaseNames = ['Created', 'Registration', 'Voting', 'Closed', 'Tallied'];
