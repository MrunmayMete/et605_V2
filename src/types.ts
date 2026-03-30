export type KC = 'KC1' | 'KC2' | 'KC3' | 'KC4' | 'KC5' | 'KC6';

export type QuestionType = 
  | 'pattern_recognition' 
  | 'pattern_extension' 
  | 'rule_identification' 
  | 'visual_interpretation' 
  | 'explanation' 
  | 'relationship';

export type Difficulty = 'easy' | 'medium' | 'hard';

export interface Hint {
  level: number;
  text: string;
}

export interface Question {
  question_id: string;
  type: QuestionType;
  difficulty: Difficulty;
  kc: KC;
  question_text: string;
  options?: string[];
  correct_answer: string;
  hints: Hint[];
  explanation: string;
  remedial: string;
}

export interface Concept {
  concept_id: string;
  concept_name: string;
  learning_material: string;
  image_url?: string;
  rule: string;
  examples: string[];
  questions: Question[];
  observation_options?: string[];
}

export interface Subtopic {
  name: string;
  concepts: Concept[];
}

export interface DomainModel {
  chapter: string;
  subtopics: Subtopic[];
}

export type ErrorType = 
  | 'pattern_misidentification' 
  | 'rule_error' 
  | 'arithmetic_error' 
  | 'visual_error' 
  | 'conceptual_error' 
  | 'guessing';

export interface Interaction {
  question_id: string;
  concept_id: string;
  kc: KC;
  response: string;
  is_correct: boolean;
  attempt_number: number;
  time_taken: number;
  hint_used: number;
  error_type: ErrorType | null;
}

export interface KCState {
  p_l: number;
  attempts: number;
  hint_count: number;
  error_history: ErrorType[];
}

export interface LearnerState {
  learner_id: string;
  current_concept: string;
  concept_mastery: Record<string, number>;
  kc_states: Record<KC, KCState>;
  performance: {
    total_attempts: number;
    correct_answers: number;
    accuracy: number;
  };
  behavior: {
    hints_used: number;
    avg_time_per_question: number;
    attempts_per_question: number;
  };
  // Derived Metrics (Section 2)
  analytics: {
    subtopic_metrics: Record<string, {
      accuracy: number;
      hint_dependency: number;
      error_rate: number;
      avg_time: number;
      efficiency: number;
      mastery: number;
      attempts: number;
    }>;
  };
  error_profile: Record<ErrorType, number>;
  interaction_history: Interaction[];
  has_taken_prior_test: boolean;
  streak: number;
  last_active_date: string | null;
}

export type Action = 
  | 'NEXT_QUESTION' 
  | 'NEXT_CONCEPT' 
  | 'RETRY' 
  | 'HINT_LEVEL_1' 
  | 'HINT_LEVEL_2' 
  | 'EXPLANATION' 
  | 'REMEDIAL';
