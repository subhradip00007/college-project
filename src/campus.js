export const programs = {
  CST: 'Computer Science and Technology',
  ME: 'Mechanical Engineering',
  CHE: 'Chemical Engineering',
}

export const rooms = Object.keys(programs).flatMap((department) =>
  Array.from({ length: 6 }, (_, index) => department + '-' + (index + 1)),
)

export const services = [
  ['Classroom', '▤', 'Tasks, files and class discussions'],
  ['Attendance', '✓', 'Your subject attendance record'],
  ['Library', '▥', 'Find a book and reserve a copy'],
]

export const campusMap =
  'https://www.google.com/maps/search/?api=1&query=Uluberia+Government+Polytechnic+Boalia'
