/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { 
  BookOpen, 
  CheckCircle, 
  ChevronRight, 
  Download, 
  HelpCircle, 
  LogOut, 
  Moon, 
  Sun, 
  Trophy, 
  User, 
  AlertCircle,
  RefreshCcw,
  ArrowRight,
  BarChart2,
  Flame,
  Hash,
  Shapes,
  Grid,
  Link2,
  Info
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { onAuthStateChanged, User as FirebaseUser } from 'firebase/auth';
import { doc, setDoc, onSnapshot } from 'firebase/firestore';
import { auth, signInWithGoogle, logout, db } from './firebase';
import { 
  LearnerState, 
  DomainModel, 
  Concept, 
  Question, 
  Action, 
  ErrorType,
  Interaction
} from './types';
import { INITIAL_LEARNER_STATE, updateLearnerModel, detectErrorType } from './learnerModel';
import { decideNextAction, selectNextQuestion, getErrorAdaptation } from './pedagogicalModel';
import domainData from './domainModel.json';

const domainModel = domainData as DomainModel;

export default function App() {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [learnerState, setLearnerState] = useState<LearnerState | null>(null);
  const [loading, setLoading] = useState(true);
  const [isDarkMode, setIsDarkMode] = useState(false);
  const [view, setView] = useState<'dashboard' | 'learning' | 'assessment' | 'profile' | 'prior_test'>('dashboard');
  
  // Tutoring Session State
  const [currentConcept, setCurrentConcept] = useState<Concept | null>(null);
  const [currentQuestion, setCurrentQuestion] = useState<Question | null>(null);
  const [userResponse, setUserResponse] = useState('');
  const [feedback, setFeedback] = useState<{ isCorrect: boolean; message: string; action: Action } | null>(null);
  const [attemptCount, setAttemptCount] = useState(1);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [startTime, setStartTime] = useState(0);
  const [showExplanation, setShowExplanation] = useState(false);
  const [hasObserved, setHasObserved] = useState(false);
  const [observationInput, setObservationInput] = useState('');
  const [isRemedialMode, setIsRemedialMode] = useState(false);
  
  // Prior Test State
  const [priorTestIndex, setPriorTestIndex] = useState(0);
  const [priorTestResults, setPriorTestResults] = useState<boolean[]>([]);

  // Auth Listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      if (!u) {
        setLearnerState(null);
        setLoading(false);
      }
    });
    return unsubscribe;
  }, []);

  // Learner State Listener
  useEffect(() => {
    if (!user) return;

    const docRef = doc(db, 'users', user.uid);
    const unsubscribe = onSnapshot(docRef, (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data() as LearnerState;
        
        // Validate current_concept against domain model
        const allConcepts = domainModel.subtopics.flatMap(s => s.concepts);
        const isValidConcept = allConcepts.some(c => c.concept_id === data.current_concept);
        
        if (!isValidConcept && allConcepts.length > 0) {
          console.warn(`Invalid current_concept found: ${data.current_concept}. Resetting to ${allConcepts[0].concept_id}`);
          data.current_concept = allConcepts[0].concept_id;
          // Update Firestore with the corrected state
          setDoc(docRef, data);
        }

        setLearnerState(data);
        if (!data.has_taken_prior_test) {
          setView('prior_test');
        }
      } else {
        // Initialize new learner state
        const initialState = INITIAL_LEARNER_STATE(user.uid);
        setDoc(docRef, initialState);
        setLearnerState(initialState);
        setView('prior_test');
      }
      setLoading(false);
    }, (error) => {
      console.error("Firestore Error: ", error);
      setLoading(false);
    });

    return unsubscribe;
  }, [user]);

  // Theme Toggle
  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDarkMode]);

  // Actions
  const handleStartConcept = (conceptId: string) => {
    console.log('Starting concept:', conceptId);
    const allConcepts = domainModel.subtopics.flatMap(s => s.concepts);
    let concept = allConcepts.find(c => c.concept_id === conceptId);
    
    // Fallback if concept not found (e.g., stale ID in Firestore)
    if (!concept) {
      console.warn(`Concept not found for ID: ${conceptId}. Defaulting to first concept.`);
      concept = allConcepts[0];
      
      // Update learner state with valid concept ID if we have a user
      if (user && learnerState) {
        const updatedState = {
          ...learnerState,
          current_concept: concept.concept_id
        };
        setDoc(doc(db, 'users', user.uid), updatedState);
        setLearnerState(updatedState);
      }
    }

    if (concept) {
      setCurrentConcept(concept);
      setView('learning');
      // Reset session
      setFeedback(null);
      setAttemptCount(1);
      setHintsUsed(0);
      setShowExplanation(false);
      setHasObserved(false);
      setObservationInput('');
      setIsRemedialMode(false);
    }
  };

  const handleStartAssessment = () => {
    if (!currentConcept || !learnerState) return;
    const question = selectNextQuestion(currentConcept, learnerState, isRemedialMode);
    setCurrentQuestion(question);
    setUserResponse('');
    setFeedback(null);
    setAttemptCount(1);
    setHintsUsed(0);
    setStartTime(Date.now());
    setShowExplanation(false);
    setView('assessment');
  };

  const handleSubmitAnswer = async () => {
    if (!currentQuestion || !learnerState || !currentConcept) return;

    const isCorrect = userResponse.trim().toLowerCase() === currentQuestion.correct_answer.toLowerCase();
    const timeTaken = (Date.now() - startTime) / 1000;
    const errorType = isCorrect ? null : detectErrorType(currentQuestion, userResponse);
    
    const action = decideNextAction(learnerState, {
      is_correct: isCorrect,
      type: currentQuestion.type,
      kc: currentQuestion.kc,
      attempt_number: attemptCount
    });

    setFeedback({
      isCorrect,
      message: isCorrect ? "Excellent! You got it right." : getErrorAdaptation(errorType || 'guessing'),
      action
    });

    if (isCorrect || action === 'REMEDIAL' || action === 'EXPLANATION') {
      // Update learner model on final result or remedial trigger
      const newState = updateLearnerModel(learnerState, {
        is_correct: isCorrect,
        question_id: currentQuestion.question_id,
        concept_id: currentConcept.concept_id,
        kc: currentQuestion.kc,
        response: userResponse,
        attempt_number: attemptCount,
        time_taken: timeTaken,
        hint_used: hintsUsed,
        error_type: errorType
      });
      
      await setDoc(doc(db, 'users', user!.uid), newState);
    } else {
      setAttemptCount(prev => prev + 1);
    }
  };

  const handleNextAction = () => {
    if (!feedback) return;

    switch (feedback.action) {
      case 'NEXT_QUESTION':
        handleStartAssessment();
        break;
      case 'NEXT_CONCEPT':
        const allConcepts = domainModel.subtopics.flatMap(s => s.concepts);
        const currentIndex = allConcepts.findIndex(c => c.concept_id === currentConcept?.concept_id);
        const nextConcept = allConcepts[currentIndex + 1];
        
        if (nextConcept && learnerState) {
          const updatedState = {
            ...learnerState,
            current_concept: nextConcept.concept_id
          };
          setDoc(doc(db, 'users', user!.uid), updatedState);
          setView('dashboard');
        } else {
          setView('dashboard');
        }
        break;
      case 'RETRY':
        setFeedback(null);
        setUserResponse('');
        setStartTime(Date.now());
        break;
      case 'HINT_LEVEL_1':
        setHintsUsed(1);
        setFeedback(null);
        setUserResponse('');
        setStartTime(Date.now());
        break;
      case 'HINT_LEVEL_2':
        setHintsUsed(2);
        setFeedback(null);
        setUserResponse('');
        setStartTime(Date.now());
        break;
      case 'EXPLANATION':
        setShowExplanation(true);
        setFeedback(null);
        break;
      case 'REMEDIAL':
        setView('learning');
        setFeedback(null);
        setIsRemedialMode(true);
        break;
      default:
        setView('dashboard');
    }
  };

  const exportData = (type: 'json' | 'csv') => {
    if (!learnerState) return;
    
    let content = '';
    let fileName = `learner_progress_${user?.uid}`;
    
    if (type === 'json') {
      content = JSON.stringify(learnerState, null, 2);
      fileName += '.json';
    } else {
      const headers = ['question_id', 'concept_id', 'kc', 'is_correct', 'attempt_number', 'time_taken', 'hint_used', 'error_type'];
      const rows = learnerState.interaction_history.map(i => [
        i.question_id, i.concept_id, i.kc, i.is_correct, i.attempt_number, i.time_taken, i.hint_used, i.error_type || ''
      ]);
      content = [headers, ...rows].map(e => e.join(",")).join("\n");
      fileName += '.csv';
    }

    const blob = new Blob([content], { type: type === 'json' ? 'application/json' : 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
  };

  const handleCompletePriorTest = async () => {
    if (!learnerState || !user) return;
    
    const newState = { ...learnerState, has_taken_prior_test: true };
    
    // Update KC mastery based on prior test results
    // Q1: KC1, Q2: KC3, Q3: KC1, Q4: KC2, Q5: KC2
    const mapping = [
      { kc: 'KC1', weight: 0.2 },
      { kc: 'KC3', weight: 0.2 },
      { kc: 'KC1', weight: 0.2 },
      { kc: 'KC2', weight: 0.2 },
      { kc: 'KC2', weight: 0.2 }
    ];

    priorTestResults.forEach((isCorrect, index) => {
      if (isCorrect && index < mapping.length) {
        const { kc, weight } = mapping[index];
        newState.kc_mastery[kc] = Math.min(1, (newState.kc_mastery[kc] || 0) + weight);
      }
    });

    // Adjust starting concept based on overall performance
    const correctCount = priorTestResults.filter(r => r).length;
    if (correctCount >= 4) {
      newState.current_concept = 'triangular_numbers'; // Skip basics if they know them
    } else if (correctCount >= 2) {
      newState.current_concept = 'odd_numbers';
    }
    
    await setDoc(doc(db, 'users', user.uid), newState);
    setLearnerState(newState);
    setView('dashboard');
  };

  const handlePriorTestAnswer = (isCorrect: boolean) => {
    const newResults = [...priorTestResults, isCorrect];
    setPriorTestResults(newResults);
    setPriorTestIndex(prev => prev + 1);
    setUserResponse('');
  };

  const growthScore = learnerState ? Math.round((learnerState.performance.accuracy * 0.7 + Math.min(1, learnerState.interaction_history.length / 20) * 0.3) * 100) : 0;
  const accuracy = (learnerState ? learnerState.performance.accuracy : 0) as number;

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-zinc-950">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-blue-500"></div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-gray-50 dark:bg-zinc-950 p-4">
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="max-w-md w-full bg-white dark:bg-zinc-900 rounded-2xl shadow-xl p-8 text-center border border-gray-100 dark:border-zinc-800"
        >
          <div className="w-16 h-16 bg-blue-100 dark:bg-blue-900/30 rounded-full flex items-center justify-center mx-auto mb-6">
            <BookOpen className="w-8 h-8 text-blue-600 dark:text-blue-400" />
          </div>
          <h1 className="text-3xl font-bold text-gray-900 dark:text-white mb-2">Pattern Tutor</h1>
          <p className="text-gray-600 dark:text-zinc-400 mb-8">Adaptive Tutoring System for Grade 6 Mathematics</p>
          <button 
            onClick={signInWithGoogle}
            className="w-full flex items-center justify-center gap-3 bg-white dark:bg-zinc-800 border border-gray-300 dark:border-zinc-700 text-gray-700 dark:text-white font-semibold py-3 px-4 rounded-xl hover:bg-gray-50 dark:hover:bg-zinc-700 transition-all shadow-sm"
          >
            <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" className="w-5 h-5" alt="Google" />
            Sign in with Google
          </button>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-zinc-950 text-gray-900 dark:text-zinc-100 transition-colors">
      {/* Header */}
      <header className="sticky top-0 z-30 bg-white/80 dark:bg-zinc-900/80 backdrop-blur-md border-b border-gray-200 dark:border-zinc-800 px-4 py-3">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-2 cursor-pointer" onClick={() => {
            if (learnerState?.has_taken_prior_test) {
              setView('dashboard');
              setCurrentConcept(null);
            } else {
              setView('prior_test');
            }
          }}>
            <BookOpen className="w-6 h-6 text-blue-600 dark:text-blue-400" />
            <span className="font-bold text-xl tracking-tight">PatternTutor</span>
          </div>
          
          <div className="flex items-center gap-4">
            <button 
              onClick={() => setIsDarkMode(!isDarkMode)}
              className="p-2 rounded-full hover:bg-gray-100 dark:hover:bg-zinc-800 transition-colors"
            >
              {isDarkMode ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
            </button>
            <div className="flex items-center gap-3 pl-4 border-l border-gray-200 dark:border-zinc-800">
              <div className="text-right hidden sm:block">
                <p className="text-sm font-medium leading-none">{user.displayName}</p>
                <p className="text-xs text-gray-500 dark:text-zinc-500 mt-1">Grade 6 Learner</p>
              </div>
              <button 
                onClick={() => setView('profile')}
                className="w-10 h-10 rounded-full bg-blue-100 dark:bg-blue-900/30 flex items-center justify-center overflow-hidden border border-blue-200 dark:border-blue-800"
              >
                {user.photoURL ? <img src={user.photoURL} alt="Avatar" /> : <User className="w-6 h-6 text-blue-600" />}
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8">
        <AnimatePresence mode="wait">
          {view === 'prior_test' && (
            <motion.div 
              key="prior_test"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="max-w-2xl mx-auto space-y-8 py-12"
            >
              <div className="text-center space-y-4">
                <h2 className="text-3xl font-bold">Welcome to your Learning Journey!</h2>
                <p className="text-gray-600 dark:text-zinc-400">Let's start with a quick check to see what you already know about patterns.</p>
                <div className="flex justify-center gap-2">
                  {[0, 1, 2, 3, 4].map((i) => (
                    <div key={i} className={`w-3 h-3 rounded-full ${i <= priorTestIndex ? 'bg-blue-500' : 'bg-gray-200 dark:bg-zinc-800'}`} />
                  ))}
                </div>
              </div>

              <div className="bg-white dark:bg-zinc-900 rounded-3xl shadow-xl border border-gray-100 dark:border-zinc-800 p-8 sm:p-10 space-y-8">
                {priorTestIndex === 0 && (
                  <div className="space-y-6">
                    <h3 className="text-xl font-bold">Question 1: What comes next in this pattern?</h3>
                    <p className="text-2xl font-mono text-center py-4">2, 4, 6, 8, ...</p>
                    <div className="grid grid-cols-2 gap-4">
                      {['9', '10', '11', '12'].map(opt => (
                        <button key={opt} onClick={() => handlePriorTestAnswer(opt === '10')} className="p-4 rounded-xl border-2 border-gray-100 dark:border-zinc-800 hover:border-blue-500 transition-all font-bold">{opt}</button>
                      ))}
                    </div>
                  </div>
                )}
                {priorTestIndex === 1 && (
                  <div className="space-y-6">
                    <h3 className="text-xl font-bold">Question 2: Identify the rule for this pattern:</h3>
                    <p className="text-2xl font-mono text-center py-4">5, 10, 15, 20, ...</p>
                    <div className="grid grid-cols-1 gap-4">
                      {['Add 5 each time', 'Multiply by 2 each time', 'Subtract 5 each time'].map(opt => (
                        <button key={opt} onClick={() => handlePriorTestAnswer(opt === 'Add 5 each time')} className="p-4 rounded-xl border-2 border-gray-100 dark:border-zinc-800 hover:border-blue-500 transition-all font-bold">{opt}</button>
                      ))}
                    </div>
                  </div>
                )}
                {priorTestIndex === 2 && (
                  <div className="space-y-6">
                    <h3 className="text-xl font-bold">Question 3: Which shape comes next?</h3>
                    <p className="text-2xl text-center py-4">△, □, △, □, ...</p>
                    <div className="grid grid-cols-2 gap-4">
                      {['△', '□'].map(opt => (
                        <button key={opt} onClick={() => handlePriorTestAnswer(opt === '△')} className="p-4 rounded-xl border-2 border-gray-100 dark:border-zinc-800 hover:border-blue-500 transition-all font-bold text-2xl">{opt}</button>
                      ))}
                    </div>
                  </div>
                )}
                {priorTestIndex === 3 && (
                  <div className="space-y-6">
                    <h3 className="text-xl font-bold">Question 4: What is the 10th term in this pattern?</h3>
                    <p className="text-2xl font-mono text-center py-4">1, 2, 3, 4, ...</p>
                    <div className="grid grid-cols-2 gap-4">
                      {['9', '10', '11', '100'].map(opt => (
                        <button key={opt} onClick={() => handlePriorTestAnswer(opt === '10')} className="p-4 rounded-xl border-2 border-gray-100 dark:border-zinc-800 hover:border-blue-500 transition-all font-bold">{opt}</button>
                      ))}
                    </div>
                  </div>
                )}
                {priorTestIndex === 4 && (
                  <div className="space-y-6">
                    <h3 className="text-xl font-bold">Question 5: If the rule is "Multiply by 3", what is the next number?</h3>
                    <p className="text-2xl font-mono text-center py-4">1, 3, 9, ...</p>
                    <div className="grid grid-cols-2 gap-4">
                      {['12', '18', '27', '81'].map(opt => (
                        <button key={opt} onClick={() => handlePriorTestAnswer(opt === '27')} className="p-4 rounded-xl border-2 border-gray-100 dark:border-zinc-800 hover:border-blue-500 transition-all font-bold">{opt}</button>
                      ))}
                    </div>
                  </div>
                )}
                {priorTestIndex === 5 && (
                  <div className="text-center space-y-6 py-8">
                    <div className="w-20 h-20 bg-green-100 dark:bg-green-900/30 rounded-full flex items-center justify-center mx-auto">
                      <Trophy className="w-10 h-10 text-green-600" />
                    </div>
                    <h3 className="text-2xl font-bold">Great job completing the check!</h3>
                    <p className="text-gray-600 dark:text-zinc-400">We've tailored your learning path based on your answers. You're all set to begin!</p>
                    <button 
                      onClick={handleCompletePriorTest}
                      className="bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 px-12 rounded-2xl transition-all shadow-lg shadow-blue-500/20"
                    >
                      Start Learning
                    </button>
                  </div>
                )}
              </div>
            </motion.div>
          )}

          {view === 'dashboard' && (
            <motion.div 
              key="dashboard"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="space-y-12 pb-20"
            >
              {/* Welcome & Current Mission */}
              <div className="space-y-8">
                <div>
                  <h2 className="text-4xl font-black text-gray-900 dark:text-white tracking-tight">Welcome back, {user.displayName?.split(' ')[0]}! 👋</h2>
                  <p className="text-gray-600 dark:text-zinc-400 mt-2 text-lg">You're doing amazing. Ready to continue your pattern adventure?</p>
                </div>

                {learnerState && (
                  <motion.div 
                    whileHover={{ y: -4 }}
                    className="bg-gradient-to-br from-blue-600 via-blue-700 to-indigo-800 rounded-[2.5rem] p-8 md:p-12 text-white shadow-2xl shadow-blue-500/30 relative overflow-hidden"
                  >
                    <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-8">
                      <div className="space-y-4">
                        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/20 backdrop-blur-md text-[10px] font-black uppercase tracking-[0.2em]">
                          <div className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                          Current Mission
                        </div>
                        <h3 className="text-4xl md:text-5xl font-black leading-none">
                          {domainModel.subtopics.flatMap(s => s.concepts).find(c => c.concept_id === learnerState.current_concept)?.concept_name || 'Start Learning'}
                        </h3>
                        
                        {/* Concept Progress Bar */}
                        <div className="space-y-2 pt-2">
                          <div className="flex items-center justify-between text-xs font-black uppercase tracking-widest text-blue-100/80">
                            <span>Mission Progress</span>
                            <span>{Math.round((learnerState.concept_mastery[learnerState.current_concept] || 0) * 100)}%</span>
                          </div>
                          <div className="w-full h-3 bg-white/20 rounded-full overflow-hidden backdrop-blur-sm border border-white/10">
                            <motion.div 
                              initial={{ width: 0 }}
                              animate={{ width: `${(learnerState.concept_mastery[learnerState.current_concept] || 0) * 100}%` }}
                              className="h-full bg-white rounded-full shadow-[0_0_12px_rgba(255,255,255,0.5)]"
                            />
                          </div>
                        </div>

                        <p className="text-blue-100 text-lg max-w-md font-medium opacity-90">
                          Master this concept to unlock the next step in your journey!
                        </p>
                      </div>
                      <button 
                        onClick={() => handleStartConcept(learnerState.current_concept || 'counting_numbers')}
                        className="bg-white text-blue-700 font-black py-5 px-10 rounded-2xl hover:bg-blue-50 transition-all flex items-center justify-center gap-3 shadow-xl text-lg group"
                      >
                        Resume Journey 
                        <ArrowRight className="w-6 h-6 group-hover:translate-x-1 transition-transform" />
                      </button>
                    </div>
                    {/* Decorative Elements */}
                    <div className="absolute top-0 right-0 -translate-y-1/2 translate-x-1/4 w-96 h-96 bg-white/10 rounded-full blur-3xl" />
                    <div className="absolute bottom-0 left-0 translate-y-1/2 -translate-x-1/4 w-64 h-64 bg-indigo-400/20 rounded-full blur-2xl" />
                  </motion.div>
                )}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
                {/* Roadmap Journey */}
                <div className="lg:col-span-8 space-y-12">
                  <div className="flex items-center justify-between">
                    <div className="space-y-1">
                      <h3 className="text-2xl font-black flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-blue-100 dark:bg-blue-900/30 flex items-center justify-center">
                          <BookOpen className="w-6 h-6 text-blue-600 dark:text-blue-400" />
                        </div>
                        Your Learning Path
                      </h3>
                      <p className="text-sm font-bold text-gray-400 pl-13">
                        {domainModel.subtopics.flatMap(s => s.concepts).filter(c => (learnerState?.concept_mastery[c.concept_id] || 0) >= 0.8).length} of {domainModel.subtopics.flatMap(s => s.concepts).length} concepts mastered
                      </p>
                    </div>
                    <div className="flex items-center gap-2 text-sm font-bold text-gray-400">
                      <Trophy className="w-4 h-4 text-yellow-500" />
                      {learnerState?.interaction_history.filter(i => i.is_correct).length} Successes
                    </div>
                  </div>
                  
                  {/* Global Progress Bar */}
                  <div className="w-full h-2 bg-gray-100 dark:bg-zinc-800 rounded-full overflow-hidden">
                    <motion.div 
                      initial={{ width: 0 }}
                      animate={{ width: `${(domainModel.subtopics.flatMap(s => s.concepts).filter(c => (learnerState?.concept_mastery[c.concept_id] || 0) >= 0.8).length / domainModel.subtopics.flatMap(s => s.concepts).length) * 100}%` }}
                      className="h-full bg-gradient-to-r from-blue-500 to-indigo-600 rounded-full"
                    />
                  </div>
                  
                  <div className="relative pl-4 sm:pl-8 space-y-16">
                    {/* The vertical line */}
                    <div className="absolute left-12 sm:left-16 top-4 bottom-4 w-1.5 bg-gray-100 dark:bg-zinc-800 rounded-full -translate-x-1/2" />
                    
                    {domainModel.subtopics.map((subtopic, sIdx) => (
                      <div key={sIdx} className="space-y-10">
                        <div className="relative z-10 flex items-center gap-4">
                          <div className="w-16 sm:w-20 h-10 rounded-full bg-gray-900 dark:bg-white text-white dark:text-gray-900 flex items-center justify-center font-black text-xs uppercase tracking-widest shadow-lg">
                            Part {sIdx + 1}
                          </div>
                          <div className="flex items-center gap-3">
                            {sIdx === 0 && <Hash className="w-5 h-5 text-blue-500" />}
                            {sIdx === 1 && <Grid className="w-5 h-5 text-purple-500" />}
                            {sIdx === 2 && <Shapes className="w-5 h-5 text-pink-500" />}
                            {sIdx === 3 && <Link2 className="w-5 h-5 text-orange-500" />}
                            <h4 className="text-xl font-black text-gray-400 dark:text-zinc-600 uppercase tracking-widest">{subtopic.name}</h4>
                          </div>
                        </div>
                        
                        <div className="space-y-8">
                          {subtopic.concepts.map((concept) => {
                            const mastery = learnerState?.concept_mastery[concept.concept_id] || 0;
                            const isCompleted = mastery >= 0.8;
                            const isCurrent = learnerState?.current_concept === concept.concept_id;
                            const isLocked = !isCompleted && !isCurrent;
                            
                            return (
                              <div key={concept.concept_id} className="relative flex items-start gap-6 sm:gap-10 group">
                                {/* Node */}
                                <div className={`relative z-10 w-16 sm:w-20 h-16 sm:h-20 rounded-full border-4 flex items-center justify-center shrink-0 transition-all duration-500 ${
                                  isCompleted 
                                    ? 'bg-green-500 border-green-200 dark:border-green-900/50 shadow-lg shadow-green-500/20' 
                                    : isCurrent 
                                      ? 'bg-blue-600 border-blue-200 dark:border-blue-900/50 scale-110 shadow-2xl shadow-blue-500/40' 
                                      : 'bg-white dark:bg-zinc-900 border-gray-100 dark:border-zinc-800'
                                }`}>
                                  {isCompleted ? (
                                    <CheckCircle className="w-8 sm:w-10 h-8 sm:h-10 text-white" />
                                  ) : isCurrent ? (
                                    <motion.div 
                                      animate={{ scale: [1, 1.15, 1] }} 
                                      transition={{ repeat: Infinity, duration: 2 }}
                                    >
                                      <ChevronRight className="w-8 sm:w-10 h-8 sm:h-10 text-white" />
                                    </motion.div>
                                  ) : (
                                    <div className="w-4 h-4 rounded-full bg-gray-200 dark:bg-zinc-800" />
                                  )}
                                </div>
                                
                                {/* Card */}
                                <motion.button
                                  whileHover={!isLocked ? { x: 8 } : {}}
                                  disabled={isLocked}
                                  onClick={() => handleStartConcept(concept.concept_id)}
                                  className={`flex-1 p-6 sm:p-8 rounded-[2rem] border-2 text-left transition-all relative overflow-hidden ${
                                    isCurrent 
                                      ? 'bg-white dark:bg-zinc-900 border-blue-500 shadow-xl' 
                                      : isCompleted
                                        ? 'bg-white dark:bg-zinc-900 border-green-100 dark:border-green-900/20'
                                        : 'bg-white dark:bg-zinc-900 border-gray-50 dark:border-zinc-900'
                                  } ${isLocked ? 'opacity-40 grayscale cursor-not-allowed' : 'hover:border-blue-400 hover:shadow-2xl'}`}
                                >
                                  <div className="space-y-2">
                                    <div className="flex items-center justify-between">
                                      <h5 className={`font-black text-xl sm:text-2xl ${isCurrent ? 'text-blue-600 dark:text-blue-400' : ''}`}>
                                        {concept.concept_name}
                                      </h5>
                                      {isCompleted && (
                                        <span className="text-[10px] font-black uppercase tracking-widest text-green-500 bg-green-50 dark:bg-green-900/20 px-3 py-1 rounded-full">
                                          Mastered
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-gray-500 dark:text-zinc-500 font-medium leading-relaxed line-clamp-2">
                                      {concept.learning_material}
                                    </p>
                                    
                                    {!isLocked && (
                                      <div className="pt-4 flex items-center gap-2 text-xs font-black uppercase tracking-widest text-blue-500 group-hover:translate-x-1 transition-transform">
                                        <span>Explore Concept</span>
                                        <ArrowRight className="w-3 h-3" />
                                      </div>
                                    )}
                                  </div>
                                  {isCurrent && (
                                    <div className="absolute top-0 right-0 w-32 h-32 bg-blue-500/5 rounded-full -translate-y-1/2 translate-x-1/2" />
                                  )}
                                </motion.button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Sidebar Stats & Goals */}
                <div className="lg:col-span-4 space-y-8">
                  <div className="sticky top-28 space-y-8">
                    {/* Growth Score Card */}
                    <div className="bg-white dark:bg-zinc-900 p-8 rounded-[2rem] shadow-sm border border-gray-100 dark:border-zinc-800 space-y-6">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-4">
                          <div className="w-14 h-14 bg-orange-100 dark:bg-orange-900/30 rounded-2xl flex items-center justify-center">
                            <Trophy className="w-7 h-7 text-orange-600 dark:text-orange-400" />
                          </div>
                          <div>
                            <p className="text-xs font-black text-gray-400 uppercase tracking-widest">Growth Score</p>
                            <p className="text-3xl font-black">{growthScore}%</p>
                          </div>
                        </div>
                        {learnerState && learnerState.streak > 0 && (
                          <div className="text-right">
                            <div className="flex items-center gap-1 text-orange-500 font-black text-xl">
                              <Flame className="w-6 h-6 fill-orange-500" />
                              {learnerState.streak}
                            </div>
                            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Day Streak</p>
                          </div>
                        )}
                      </div>
                      
                      <div className="h-px bg-gray-100 dark:bg-zinc-800" />
                      
                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-1">
                          <p className="text-2xl font-black">{learnerState?.performance.correct_answers}</p>
                          <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Successes</p>
                        </div>
                        <div className="space-y-1 text-right">
                          <p className="text-2xl font-black">{learnerState?.interaction_history.length}</p>
                          <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Total Steps</p>
                        </div>
                      </div>
                    </div>

                    {/* Daily Goal Card */}
                    <div className="bg-white dark:bg-zinc-900 p-8 rounded-[2rem] shadow-sm border border-gray-100 dark:border-zinc-800 space-y-6">
                      <h4 className="font-black text-lg flex items-center gap-3">
                        <RefreshCcw className="w-5 h-5 text-blue-500" />
                        Daily Momentum
                      </h4>
                      <div className="space-y-4">
                        <div className="flex justify-between items-end">
                          <span className="text-sm font-bold text-gray-500">Goal: 10 steps</span>
                          <span className="text-2xl font-black text-blue-600">{Math.min(100, (learnerState?.interaction_history.length || 0) * 10)}%</span>
                        </div>
                        <div className="h-4 bg-gray-100 dark:bg-zinc-800 rounded-full overflow-hidden p-1">
                          <motion.div 
                            initial={{ width: 0 }}
                            animate={{ width: `${Math.min(100, (learnerState?.interaction_history.length || 0) * 10)}%` }}
                            className="h-full bg-blue-500 rounded-full shadow-lg shadow-blue-500/20" 
                          />
                        </div>
                        <p className="text-xs text-center text-gray-500 font-medium">
                          {learnerState?.interaction_history.length || 0 >= 10 
                            ? "Goal reached! You're on fire! 🔥" 
                            : `${10 - (learnerState?.interaction_history.length || 0)} more steps to reach your goal!`}
                        </p>
                      </div>
                    </div>

                    {/* Achievements Preview */}
                    <div className="bg-zinc-900 dark:bg-white rounded-[2rem] p-8 text-white dark:text-zinc-900 space-y-6">
                      <h4 className="font-black text-lg">Recent Badges</h4>
                      <div className="flex flex-wrap gap-3">
                        {learnerState?.performance.correct_answers || 0 >= 1 && (
                          <div className="w-12 h-12 rounded-xl bg-white/10 dark:bg-zinc-100 flex items-center justify-center" title="First Success">
                            <CheckCircle className="w-6 h-6 text-green-400 dark:text-green-600" />
                          </div>
                        )}
                        {learnerState?.performance.correct_answers || 0 >= 10 && (
                          <div className="w-12 h-12 rounded-xl bg-white/10 dark:bg-zinc-100 flex items-center justify-center" title="Pattern Scout">
                            <Trophy className="w-6 h-6 text-yellow-400 dark:text-yellow-600" />
                          </div>
                        )}
                        <div className="w-12 h-12 rounded-xl border-2 border-dashed border-white/20 dark:border-zinc-200 flex items-center justify-center text-white/20 dark:text-zinc-200">
                          ?
                        </div>
                      </div>
                      <button 
                        onClick={() => setView('profile')}
                        className="w-full py-3 rounded-xl bg-white/10 dark:bg-zinc-100 text-sm font-bold hover:bg-white/20 dark:hover:bg-zinc-200 transition-colors"
                      >
                        View All Achievements
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {view === 'learning' && currentConcept && (
            <motion.div 
              key="learning"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="max-w-3xl mx-auto space-y-8"
            >
              <div className="flex items-center justify-between">
                <button 
                  onClick={() => setView('dashboard')} 
                  className="px-4 py-2 rounded-xl bg-gray-100 dark:bg-zinc-800 text-sm font-black text-gray-600 dark:text-zinc-400 hover:bg-gray-200 dark:hover:bg-zinc-700 transition-all flex items-center gap-2 group"
                >
                  <ChevronRight className="w-4 h-4 rotate-180 group-hover:-translate-x-1 transition-transform" /> 
                  Back to Dashboard
                </button>
                <div className="flex items-center gap-3">
                  <div className="w-2 h-2 rounded-full bg-blue-500 animate-pulse" />
                  <span className="text-sm font-black text-blue-600 dark:text-blue-400 uppercase tracking-widest">Learning Mode</span>
                </div>
              </div>

              <div className="bg-white dark:bg-zinc-900 rounded-3xl shadow-xl border border-gray-100 dark:border-zinc-800 overflow-hidden">
                <div className="p-8 sm:p-12 space-y-8">
                  <div className="space-y-4">
                    <h2 className="text-4xl font-black text-gray-900 dark:text-white leading-tight">{currentConcept.concept_name}</h2>
                    <div className="h-1.5 w-24 bg-blue-500 rounded-full" />
                  </div>

                  <div className="prose dark:prose-invert max-w-none">
                    <p className="text-xl text-gray-600 dark:text-zinc-300 leading-relaxed">
                      {currentConcept.learning_material}
                    </p>
                  </div>

                  <div className="bg-gray-50 dark:bg-zinc-800/50 rounded-2xl p-6 border border-gray-100 dark:border-zinc-800">
                    <h4 className="font-bold text-sm text-gray-400 uppercase tracking-widest mb-4">The Rule</h4>
                    <code className="text-2xl font-mono text-blue-600 dark:text-blue-400">{currentConcept.rule}</code>
                  </div>

                  <div className="space-y-4">
                    <h4 className="font-bold text-sm text-gray-400 uppercase tracking-widest">Examples</h4>
                    <div className="grid grid-cols-1 gap-4">
                      {currentConcept.examples.map((ex, i) => (
                        <div key={i} className="bg-blue-50 dark:bg-blue-900/10 p-4 rounded-xl border border-blue-100 dark:border-blue-900/30 text-lg font-medium">
                          {ex}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Step 3.2 — Observation Prompt (MANDATORY) */}
                  <div className="bg-orange-50 dark:bg-orange-900/10 p-8 rounded-3xl border-2 border-dashed border-orange-200 dark:border-orange-900/30 space-y-6">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 bg-orange-500 rounded-full flex items-center justify-center text-white">
                        <HelpCircle className="w-6 h-6" />
                      </div>
                      <h4 className="text-xl font-black text-orange-700 dark:text-orange-400">Time to Observe!</h4>
                    </div>
                    
                    <div className="space-y-4">
                      <p className="text-lg font-bold text-orange-800 dark:text-orange-300">
                        Take a close look at the examples above. 
                        <span className="block mt-2 font-black">What do you notice? How is the pattern changing?</span>
                      </p>
                      <textarea 
                        value={observationInput}
                        onChange={(e) => setObservationInput(e.target.value)}
                        placeholder="Share your thoughts... (e.g., 'The numbers go up by 2 each time')"
                        className="w-full p-4 rounded-2xl border-2 border-orange-100 dark:border-orange-900/20 bg-white dark:bg-zinc-800 focus:border-orange-500 outline-none transition-all min-h-[100px]"
                      />
                      {observationInput.length > 0 && observationInput.length < 10 && (
                        <p className="text-amber-600 dark:text-amber-400 text-sm flex items-center gap-2 font-bold animate-pulse">
                          <Info className="w-4 h-4" />
                          Can you tell me a bit more? What exactly do you see happening between the numbers?
                        </p>
                      )}
                      <div className="flex flex-col sm:flex-row gap-4">
                        <button 
                          onClick={() => setObservationInput("I notice that each number in the sequence is " + (currentConcept.concept_id === 'counting_numbers' ? 'increasing by 1.' : 'changing in a specific way.'))}
                          className="text-sm font-bold text-orange-600 dark:text-orange-400 hover:underline flex items-center gap-1"
                        >
                          <HelpCircle className="w-4 h-4" /> Need a hint to start?
                        </button>
                        <button 
                          onClick={() => setHasObserved(true)}
                          disabled={observationInput.trim().length < 10}
                          className="flex-1 bg-orange-500 hover:bg-orange-600 disabled:bg-gray-300 dark:disabled:bg-zinc-800 text-white font-black py-4 rounded-2xl transition-all shadow-lg shadow-orange-500/20"
                        >
                          I've made my observation!
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="bg-gray-50 dark:bg-zinc-800/80 p-6 flex justify-end">
                  <button 
                    onClick={handleStartAssessment}
                    disabled={!hasObserved}
                    className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-300 dark:disabled:bg-zinc-700 text-white font-bold py-3 px-8 rounded-2xl transition-all shadow-lg shadow-blue-500/20"
                  >
                    Start Practice <ArrowRight className="w-5 h-5" />
                  </button>
                </div>
              </div>
            </motion.div>
          )}

          {view === 'assessment' && currentQuestion && (
            <motion.div 
              key="assessment"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="max-w-2xl mx-auto space-y-8"
            >
              <div className="flex items-center justify-between">
                <button 
                  onClick={() => setView('dashboard')} 
                  className="px-4 py-2 rounded-xl bg-gray-100 dark:bg-zinc-800 text-sm font-black text-gray-600 dark:text-zinc-400 hover:bg-gray-200 dark:hover:bg-zinc-700 transition-all flex items-center gap-2 group"
                >
                  <ChevronRight className="w-4 h-4 rotate-180 group-hover:-translate-x-1 transition-transform" /> 
                  Exit Practice
                </button>
                <div className="flex items-center gap-3">
                  <div className="w-2 h-2 rounded-full bg-blue-500 animate-pulse" />
                  <span className="text-sm font-black text-blue-600 dark:text-blue-400 uppercase tracking-widest">Learning Challenge</span>
                </div>
              </div>

              <div className="bg-white dark:bg-zinc-900 rounded-3xl shadow-xl border border-gray-100 dark:border-zinc-800 overflow-hidden">
                <div className="p-8 sm:p-10 space-y-8">
                  <div className="space-y-2">
                    <span className="text-xs font-bold text-blue-500 uppercase tracking-widest">{currentQuestion.difficulty} • {currentQuestion.kc}</span>
                    <h3 className="text-2xl font-bold text-gray-900 dark:text-white leading-snug">
                      {currentQuestion.question_text}
                    </h3>
                  </div>

                  {currentQuestion.options ? (
                    <div className="grid grid-cols-1 gap-3">
                      {currentQuestion.options.map((opt, i) => (
                        <button
                          key={i}
                          onClick={() => setUserResponse(opt)}
                          className={`p-4 rounded-2xl border-2 text-left transition-all font-medium ${
                            userResponse === opt 
                              ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300' 
                              : 'border-gray-100 dark:border-zinc-800 hover:border-gray-300 dark:hover:border-zinc-700'
                          }`}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <input 
                      type="text"
                      value={userResponse}
                      onChange={(e) => setUserResponse(e.target.value)}
                      placeholder="Type your answer here..."
                      className="w-full p-4 rounded-2xl border-2 border-gray-100 dark:border-zinc-800 bg-gray-50 dark:bg-zinc-800 focus:border-blue-500 outline-none transition-all text-lg"
                    />
                  )}

                      {feedback && (
                    <motion.div 
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      className={`p-6 rounded-2xl flex gap-4 ${
                        feedback.isCorrect 
                          ? 'bg-green-50 dark:bg-green-900/20 border border-green-100 dark:border-green-900/30 text-green-800 dark:text-green-300' 
                          : 'bg-orange-50 dark:bg-orange-900/20 border border-orange-100 dark:border-orange-900/30 text-orange-800 dark:text-orange-300'
                      }`}
                    >
                      {feedback.isCorrect ? <CheckCircle className="w-6 h-6 shrink-0" /> : <AlertCircle className="w-6 h-6 shrink-0" />}
                      <div className="space-y-1">
                        <p className="font-bold">{feedback.isCorrect ? 'Wonderful!' : 'Almost there!'}</p>
                        <p className="text-sm opacity-90">{feedback.message}</p>
                      </div>
                    </motion.div>
                  )}

                  {hintsUsed > 0 && !feedback?.isCorrect && (
                    <div className="bg-blue-50 dark:bg-blue-900/10 p-4 rounded-xl border border-blue-100 dark:border-blue-900/30 flex gap-3">
                      <HelpCircle className="w-5 h-5 text-blue-500 shrink-0" />
                      <div className="text-sm">
                        <p className="font-bold text-blue-700 dark:text-blue-300 mb-1">Hint Level {hintsUsed}</p>
                        <p className="text-blue-600 dark:text-blue-400 italic">"{currentQuestion.hints[Math.min(hintsUsed - 1, currentQuestion.hints.length - 1)].text}"</p>
                      </div>
                    </div>
                  )}

                  {showExplanation && (
                    <div className="bg-purple-50 dark:bg-purple-900/10 p-6 rounded-2xl border border-purple-100 dark:border-purple-900/30 space-y-3">
                      <h4 className="font-bold text-purple-700 dark:text-purple-300 flex items-center gap-2">
                        <BookOpen className="w-5 h-5" /> Detailed Explanation
                      </h4>
                      <div className="space-y-4">
                        <div className="p-4 bg-white/50 dark:bg-zinc-800/50 rounded-xl border border-purple-100 dark:border-purple-900/30">
                          <p className="text-sm font-black text-purple-800 dark:text-purple-300 mb-1 uppercase tracking-wider">Why is this correct?</p>
                          <p className="text-purple-600 dark:text-purple-400 leading-relaxed">
                            {currentQuestion.explanation}
                          </p>
                        </div>
                        <div className="p-4 bg-white/50 dark:bg-zinc-800/50 rounded-xl border border-purple-100 dark:border-purple-900/30">
                          <p className="text-sm font-black text-purple-800 dark:text-purple-300 mb-1 uppercase tracking-wider">Key Concept</p>
                          <p className="text-purple-600 dark:text-purple-400 leading-relaxed">
                            {currentQuestion.remedial}
                          </p>
                        </div>
                      </div>
                      <p className="text-sm font-bold mt-4">The correct answer was: <span className="bg-purple-200 dark:bg-purple-800 px-2 py-1 rounded">{currentQuestion.correct_answer}</span></p>
                    </div>
                  )}
                </div>

                <div className="bg-gray-50 dark:bg-zinc-800/80 p-6 flex justify-between items-center">
                  {!feedback ? (
                    <>
                      <button 
                        onClick={() => setHintsUsed(prev => prev + 1)}
                        disabled={hintsUsed >= currentQuestion.hints.length}
                        className="text-sm font-bold text-gray-500 hover:text-blue-500 disabled:opacity-30 flex items-center gap-1"
                      >
                        <HelpCircle className="w-4 h-4" /> Need a hint?
                      </button>
                      <button 
                        onClick={handleSubmitAnswer}
                        disabled={!userResponse}
                        className="bg-blue-600 hover:bg-blue-700 disabled:bg-gray-300 dark:disabled:bg-zinc-700 text-white font-bold py-3 px-10 rounded-2xl transition-all shadow-lg shadow-blue-500/20"
                      >
                        Check my work
                      </button>
                    </>
                  ) : (
                    <button 
                      onClick={handleNextAction}
                      className="w-full bg-gray-900 dark:bg-white text-white dark:text-gray-900 font-bold py-4 rounded-2xl hover:opacity-90 transition-all flex items-center justify-center gap-2"
                    >
                      {feedback.action === 'RETRY' ? 'Try Again' : feedback.action === 'NEXT_QUESTION' ? 'Next Question' : 'Continue'}
                      <ChevronRight className="w-5 h-5" />
                    </button>
                  )}
                </div>
              </div>
            </motion.div>
          )}

          {view === 'profile' && learnerState && (
            <motion.div 
              key="profile"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="max-w-4xl mx-auto space-y-8"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-3xl font-bold">Your Learning Journey</h2>
                <button onClick={logout} className="flex items-center gap-2 text-red-500 font-bold hover:bg-red-50 dark:hover:bg-red-900/10 px-4 py-2 rounded-xl transition-colors">
                  <LogOut className="w-5 h-5" /> Sign Out
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="md:col-span-1 space-y-6">
                  <div className="bg-white dark:bg-zinc-900 p-8 rounded-3xl shadow-sm border border-gray-100 dark:border-zinc-800 text-center">
                    <div className="w-24 h-24 rounded-full bg-blue-100 dark:bg-blue-900/30 flex items-center justify-center mx-auto mb-4 overflow-hidden border-4 border-white dark:border-zinc-800 shadow-md">
                      {user.photoURL ? <img src={user.photoURL} alt="Avatar" /> : <User className="w-12 h-12 text-blue-600" />}
                    </div>
                    <h3 className="text-xl font-bold">{user.displayName}</h3>
                    <p className="text-gray-500 text-sm mb-6">{user.email}</p>
                    <div className="flex justify-center gap-4">
                      <div className="text-center">
                        <p className="text-2xl font-black">{learnerState.performance.correct_answers}</p>
                        <p className="text-[10px] uppercase font-bold text-gray-400 tracking-widest">Achievements</p>
                      </div>
                      <div className="w-px h-10 bg-gray-100 dark:bg-zinc-800" />
                      <div className="text-center">
                        <p className="text-2xl font-black">{learnerState.performance.total_attempts}</p>
                        <p className="text-[10px] uppercase font-bold text-gray-400 tracking-widest">Practice Steps</p>
                      </div>
                    </div>
                  </div>

                  <div className="bg-white dark:bg-zinc-900 p-6 rounded-3xl shadow-sm border border-gray-100 dark:border-zinc-800 space-y-4">
                    <h4 className="font-bold flex items-center gap-2">
                      <Download className="w-5 h-5 text-blue-500" /> Export Journey
                    </h4>
                    <p className="text-sm text-gray-500">Download your learning data for offline review.</p>
                    <div className="grid grid-cols-2 gap-3">
                      <button onClick={() => exportData('json')} className="bg-gray-100 dark:bg-zinc-800 hover:bg-gray-200 dark:hover:bg-zinc-700 py-2 rounded-xl text-sm font-bold transition-colors">JSON</button>
                      <button onClick={() => exportData('csv')} className="bg-gray-100 dark:bg-zinc-800 hover:bg-gray-200 dark:hover:bg-zinc-700 py-2 rounded-xl text-sm font-bold transition-colors">CSV</button>
                    </div>
                  </div>
                </div>

                <div className="md:col-span-2 space-y-6">
                  <div className="bg-white dark:bg-zinc-900 p-8 rounded-3xl shadow-sm border border-gray-100 dark:border-zinc-800">
                    <h4 className="font-bold text-xl mb-6 flex items-center gap-2">
                      <RefreshCcw className="w-5 h-5 text-orange-500" /> Learning Opportunities
                    </h4>
                    <div className="space-y-4">
                      {Object.entries(learnerState.error_profile).map(([error, count]) => (
                        <div key={error} className="flex items-center justify-between">
                          <span className="text-sm font-medium capitalize">{error.replace(/_/g, ' ')}</span>
                          <div className="flex items-center gap-3 flex-1 max-w-[200px] ml-4">
                            <div className="flex-1 h-2 bg-gray-100 dark:bg-zinc-800 rounded-full overflow-hidden">
                              <div className="bg-orange-500 h-full" style={{ width: `${Math.min(100, (Number(count) / (learnerState.performance.total_attempts || 1)) * 100)}%` }} />
                            </div>
                            <span className="text-xs font-bold w-6 text-right">{count}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="bg-white dark:bg-zinc-900 p-8 rounded-3xl shadow-sm border border-gray-100 dark:border-zinc-800">
                    <h4 className="font-bold text-xl mb-6">Recent Activity</h4>
                    <div className="space-y-4">
                      {learnerState.interaction_history.slice(-5).reverse().map((interaction, i) => (
                        <div key={i} className="flex items-center justify-between p-4 bg-gray-50 dark:bg-zinc-800/50 rounded-2xl border border-gray-100 dark:border-zinc-800">
                          <div className="flex items-center gap-4">
                            <div className={`w-10 h-10 rounded-full flex items-center justify-center ${interaction.is_correct ? 'bg-green-100 text-green-600' : 'bg-red-100 text-red-600'}`}>
                              {interaction.is_correct ? <CheckCircle className="w-5 h-5" /> : <AlertCircle className="w-5 h-5" />}
                            </div>
                            <div>
                              <p className="font-bold text-sm">{interaction.concept_id.replace(/_/g, ' ')}</p>
                              <p className="text-xs text-gray-500">{interaction.kc} • {interaction.time_taken.toFixed(1)}s</p>
                            </div>
                          </div>
                          <div className="text-right">
                            <p className={`text-xs font-bold uppercase tracking-widest ${interaction.is_correct ? 'text-green-600' : 'text-orange-600'}`}>
                              {interaction.is_correct ? 'Success' : 'Learning Opportunity'}
                            </p>
                          </div>
                        </div>
                      ))}
                      {learnerState.interaction_history.length === 0 && (
                        <p className="text-center text-gray-500 py-8">No activity yet. Start learning to see your progress!</p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Footer */}
      <footer className="max-w-7xl mx-auto p-8 text-center text-gray-400 dark:text-zinc-600 text-sm">
        <p>© 2026 PatternTutor Adaptive Tutoring System • Grade 6 Mathematics</p>
      </footer>
    </div>
  );
}
