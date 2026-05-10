
let currentUser = null;
let questions = [];
let currentIndex = 0;
let answers = {};

function $(id){ return document.getElementById(id); }
function setMsg(t){ const el = $('msg'); if(el) el.textContent = t; }

function getUsers(){ return JSON.parse(localStorage.getItem('cbt_users') || '{}'); }
function saveUsers(u){ localStorage.setItem('cbt_users', JSON.stringify(u)); }

function signup(){
  const email = $('email').value.trim();
  const password = $('password').value;
  if(!email || !password) return setMsg('Enter email and password.');
  const users = getUsers();
  users[email] = { password };
  saveUsers(users);
  setMsg('Sign up successful.');
}

function login(){
  const email = $('email').value.trim();
  const password = $('password').value;
  const users = getUsers();
  if(!users[email] || users[email].password !== password){
    return setMsg('Invalid email or password.');
  }
  currentUser = email;
  setMsg('Login successful.');
  startExam();
}

function adminLogin(){
  if($('adminPassword').value !== 'admin123') return alert('Wrong password');
  $('loginBox').style.display = 'none';
  $('adminPanel').style.display = 'block';
}

async function waitForFirebase() {
  let tries = 0;
  while (!window.firestoreDb && tries < 100) {
    await new Promise(r => setTimeout(r, 100));
    tries++;
  }
  return window.firestoreDb || null;
}

async function uploadQuestionsJSON(){
  const input = $('jsonFile');
  if(!input.files.length) return alert('Please choose a JSON file.');

  const db = await waitForFirebase();
  if (!db) return alert('Firebase is not ready.');

  try{
    const text = await input.files[0].text();
    const data = JSON.parse(text);
    if(!Array.isArray(data)) throw new Error('JSON must be an array');

    // Optional: clear existing questions
    const existing = await db.collection('questions').get();
    const batch = db.batch();
    existing.forEach(doc => batch.delete(doc.ref));
    await batch.commit();

    let count = 0;
    for(const q of data){
      const options = q.options || [q.option1,q.option2,q.option3,q.option4].filter(Boolean);
      if(!q.question || options.length < 2 || !q.answer) continue;

      await db.collection('questions').add({
        question: q.question,
        options,
        answer: q.answer,
        section: q.section || ''
      });
      count++;
    }

    alert(count + ' questions uploaded successfully to Firebase.');
  } catch(e){
    alert('Upload failed: ' + e.message);
  }
}

async function startExam(){
  const db = await waitForFirebase();
  if (!db) {
    return setMsg('Firebase is not ready.');
  }

  const snapshot = await db.collection('questions').get();
  questions = [];
  snapshot.forEach(doc => questions.push(doc.data()));

  if(!questions.length){
    return setMsg('No questions uploaded yet. Contact admin.');
  }

  $('authBox').style.display = 'none';
  $('examBox').style.display = 'block';
  currentIndex = 0;
  answers = {};
  renderQuestion();
}

function renderQuestion(){
  const q = questions[currentIndex];
  $('qCounter').textContent = `Question ${currentIndex + 1} of ${questions.length}`;
  $('questionText').textContent = q.question;
  const optionsDiv = $('options');
  optionsDiv.innerHTML = '';

  q.options.forEach(opt => {
    const label = document.createElement('label');
    label.className = 'option';
    const checked = answers[currentIndex] === opt ? 'checked' : '';
    label.innerHTML = `<input type="radio" name="option" value="${escapeHtml(opt)}" ${checked}> ${escapeHtml(opt)}`;
    label.querySelector('input').addEventListener('change', () => {
      answers[currentIndex] = opt;
    });
    optionsDiv.appendChild(label);
  });
}

function escapeHtml(s){
  return String(s).replace(/[&<>"']/g, c => ({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  }[c]));
}

function nextQuestion(){
  if(currentIndex < questions.length - 1){
    currentIndex++;
    renderQuestion();
  }
}

function prevQuestion(){
  if(currentIndex > 0){
    currentIndex--;
    renderQuestion();
  }
}

async function submitExam(){
  const db = await waitForFirebase();
  if (!db) return alert('Firebase is not ready.');

  let score = 0;
  questions.forEach((q, i) => {
    if(answers[i] === q.answer) score++;
  });

  await db.collection('results').add({
    email: currentUser,
    score,
    total: questions.length,
    date: new Date().toISOString()
  });

  alert(`Exam submitted!\nScore: ${score}/${questions.length}`);
  location.reload();
}

async function viewResults(){
  const db = await waitForFirebase();
  if (!db) return alert('Firebase is not ready.');

  const snapshot = await db.collection('results').orderBy('date', 'desc').get();
  const results = [];
  snapshot.forEach(doc => results.push(doc.data()));
  $('resultsBox').textContent = JSON.stringify(results, null, 2);
}
