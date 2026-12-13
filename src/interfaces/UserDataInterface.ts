//make an interface based off this const columns = [
//   { key: "firstName", label: "First Name" },
//   { key: "lastName", label: "Last Name" },
//   { key: "email", label: "Email" },
//   { key: "CME_Credits", label: "CME Credits" },
//   { key: "remainingCredits", label: "Remaining Credits" },
//   { key: "specializations", label: "Specializations" },
//   { key: "role", label: "Role" },
//   { key: "country", label: "Country" },
//   { key: "city", label: "City" },
//   { key: "organization", label: "Organization" },
// ];

export interface ModuleInterface {
  id?: number;
  name: string;
  module_id: string;
  description?: string;
  version?: string;
  downloadLink?: string;
  language?: string | null;
  packageSize?: string | null;
  redirect_module_id?: number | null;
  credit_type?: string | null;
  //categories array is needed for "basic" module filtering 
  categories?: string[];
}

export interface QuizScoreInterface {
  id: number;
  score: number;
  date_taken: string;
  module: ModuleInterface;
}

export interface TranscriptRecordInterface {
    recordId: string;
    displayId: string | null;
    title: string;
    type: string;

    attemptNumber?: number;

    training: string;

    specializations: string[];

    completedAt: string;

    score: number;

    status: string;
    cme?: TranscriptCmeEvidence;
}

export interface TranscriptCmeLedgerRecord {
  ledgerId: number;
  year: number;
  creditsAwarded: number;
  kind: 'positive_award' | 'zero_credit_marker' | 'unexpected';
  recordedAt: string | null;
  creditedScore: number | null;
  creditedCompletionAt: string | null;
}

export interface TranscriptCmeEvidence {
  applicability: 'cme' | 'not_applicable' | 'unknown';
  currentMetadataCreditType: string | null;
  selectedYearCredits: number | null;
  evidenceStatus: 'award_recorded' | 'historical_marker' | 'no_award_record'
    | 'multiple_records' | 'not_applicable' | 'unknown';
  latestResult: 'passed' | 'failed' | 'unknown' | 'not_applicable';
  warnings: string[];
  records: TranscriptCmeLedgerRecord[];
}

export interface TranscriptAnnualSummary {
  status: 'available' | 'unavailable';
  year: number;
  openingCredits: number | null;
  awardedCredits: number | null;
  totalCredits: number | null;
  targetCredits: 50;
}

export interface TranscriptResponse {
  transcript: TranscriptRecordInterface[];
  cme?: {
    selectedYear: number | null;
    availableYears: number[];
    annualSummary: TranscriptAnnualSummary | null;
  };
}

export interface QuizScoreUpdateResponseInterface {
  message: string;
  quizScore: QuizScoreInterface;
}

export interface UserDataInterface {
  id: number;
  wired_user_id: string;
  first_name: string;
  last_name: string;
  email: string;

  role_id?: number;
  country_id?: number | null;
  city_id?: number | null;
  organization_id?: number | null;

  previousYearCmeCredits?: number;
  currentYearCmeCredits?: number;

  basicCompletionPercent?: number;
  quizScores?: QuizScoreInterface[];
  specializations: {name: string, id: number}[];

  role: {name: "SuperAdmin" | "Admin" | "User", id: number};
  country: { name: string, id: number };
  city: {name: string, id: number};
  organization: {name: string,  id: number};
}

export interface UserSearchBroadResponse {
  users: UserDataInterface[];
  totalCount: number;
  totalPages: number;
  pageCount: number;
}

export interface ProgressItem {
  completed: number;
  total: number;
  percent: number;
}

export interface SpecializationProgress extends ProgressItem {
  id: number;
  name: string;
}

export interface LearningProgress {
  basicTraining: ProgressItem;
  act: ProgressItem;
  specializations: SpecializationProgress[];
}
