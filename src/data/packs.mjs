export const HABIT_PACKS = [
  {
    id: 'fitness',
    name: 'Fitness',
    description: 'Movement, hydration, and wind-down',
    habits: [
      { name:'Morning stretch', icon:'🧘', color:'#34C759', type:'daily', timeOfDay:'morning' },
      { name:'Workout', icon:'💪', color:'#FF3B30', type:'weekdays', timeOfDay:'evening' },
      { name:'Drink 2L water', icon:'💧', color:'#00C7BE', type:'daily', timeOfDay:'anytime' },
      { name:'Sleep by 11pm', icon:'😴', color:'#5856D6', type:'daily', timeOfDay:'evening' }
    ]
  },
  {
    id: 'reading',
    name: 'Reading',
    description: 'Build a daily reading habit',
    habits: [
      { name:'Read 10 pages', icon:'📚', color:'#FF9500', type:'daily', timeOfDay:'evening' },
      { name:'Read before bed', icon:'📖', color:'#AF52DE', type:'daily', timeOfDay:'evening' }
    ]
  },
  {
    id: 'focus',
    name: 'Focus',
    description: 'Deep work and mindfulness',
    habits: [
      { name:'Meditate 10min', icon:'🧘', color:'#AF52DE', type:'daily', timeOfDay:'morning' },
      { name:'Deep work session', icon:'🎯', color:'#007AFF', type:'weekdays', timeOfDay:'morning' },
      { name:'No phone 1h before bed', icon:'🌙', color:'#5856D6', type:'daily', timeOfDay:'evening' }
    ]
  },
  {
    id: 'sobriety',
    name: 'Sobriety',
    description: 'Track a clean-day streak',
    habits: [
      { name:'Stay clean today', icon:'⭐', color:'#34C759', type:'daily', timeOfDay:'evening' }
    ]
  }
];