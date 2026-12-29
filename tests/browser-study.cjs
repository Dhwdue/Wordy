// Runs in tests/browser.cjs's disposable notebook. All provider replies below are synthetic.
const assert = require('node:assert/strict');

module.exports = async function checkAIStudy(page) {
  await page.locator('#gear').click();
  await page.locator('[data-seg="vendor"] [data-v="openai"]').click();
  await page.locator('[data-seg="method"] [data-v="openai"]').click();
  await page.locator('#s-key').fill('study-test-key');
  await page.locator('#gear').click();
  await page.locator('#quizbtn').click();
  await page.locator('[data-f="all"]').click();
  await page.locator('[data-seg="qsrc"] [data-v="ai"]').click();
  await page.keyboard.press('Escape');

  const endpoint = 'https://api.openai.com/v1/chat/completions';
  let storyMode = 'ok', stories = 0, translations = 0, quizzes = 0, quizError = false, rewrites = 0;
  let releaseTranslation, releaseStory, finishQuiz, heldQuiz;
  const firstTranslation = new Promise(resolve => { releaseTranslation = resolve; });
  const heldStory = new Promise(resolve => { releaseStory = resolve; });
  let storyWords, quizWords;
  const failures = [];
  page.on('dialog', remember);
  function remember(dialog) { failures.push(dialog.message()); } // The harness accepts dialogs.
  await page.route(endpoint, async route => {
    const prompt = route.request().postDataJSON().messages[0].content;
    let text;
    if (prompt.startsWith('Write short scenes')) {
      stories++;
      storyWords = [...prompt.matchAll(/^- (.*?) \(/gm)].map(match => match[1]);
      if (storyMode === 'hold') await heldStory;
      text = storyMode === 'invalid' ? 'no story' : JSON.stringify([
        `Alex: What did you choose?\nSam: I chose [[${storyWords[0]}]].`,
        `We found [[${storyWords[1]}]] in the second passage.`,
        ...storyWords.slice(2).map(phrase => `Next we tried [[${phrase}]].`),
      ]);
    } else if (prompt.startsWith('Simplify this English scene')) {
      rewrites++;
      assert(prompt.includes('We found ' + storyWords[1] + ' in the second passage.'));
      text = JSON.stringify([`Look at [[${storyWords[1]}]].`]);
    } else if (prompt.startsWith('Translate this English passage')) {
      const n = ++translations;
      if (n === 1) await firstTranslation;
      text = 'Translation ' + n;
    } else if (prompt.startsWith('Write one new fill-in-the-blank')) {
      quizzes++;
      quizWords = [...prompt.matchAll(/^- (.*?) \(/gm)].map(match => match[1]);
      if (heldQuiz) await heldQuiz;
      text = quizError ? 'no quiz' : JSON.stringify(quizWords.map((phrase, i) => ({
        phrase, sentence: `Question ${i + 1}: use ______ here.`,
      })));
    } else {
      throw new Error('Unexpected synthetic study request');
    }
    await route.fulfill({ json: { choices: [{ message: { content: text } }] } });
  });

  try {
    const learn = async () => {
      await page.locator('#learnbtn').click();
      await page.locator('[data-f="all"]').click();
      await page.locator('#lstart').click();
    };
    await learn();
    await page.locator('.scene-speaker').first().waitFor();
    assert.deepEqual(await page.locator('.scene-speaker').allTextContents(), ['Alex', 'Sam']);
    await page.evaluate(() => {
      window.sceneSpeech = [];
      speechSynthesis.speak = line => window.sceneSpeech.push(line.text);
      speechSynthesis.cancel = () => window.sceneSpeech.push('cancel');
    });
    await page.getByRole('button', { name: 'Listen', exact: true }).click();
    assert.equal(await page.locator('#llisten').textContent(), 'Stop');
    assert.deepEqual(await page.evaluate(() => window.sceneSpeech), [`What did you choose?\nI chose ${storyWords[0]}.`]);
    await page.locator('.prose .tw').click();
    assert.equal(await page.locator('.peek b').textContent(), storyWords[0]);
    const translating = page.waitForRequest(endpoint);
    await page.locator('#ltrans').click(); await translating;
    await page.locator('#lnext').click();
    assert.equal(await page.locator('.peek').count(), 0);
    assert.equal(await page.locator('.scene-speaker').count(), 0);
    assert.equal(await page.evaluate(() => window.sceneSpeech.at(-1)), 'cancel');
    await page.locator('#ltrans').click();
    await page.getByText('Translation 2', { exact: true }).waitFor();
    const finished = page.waitForResponse(endpoint);
    releaseTranslation(); await finished;
    await page.waitForFunction(() => !document.querySelector('#conn').textContent.includes('Working'));
    assert.equal(await page.locator('.ltrans').innerText(), 'Translation 2');
    await page.locator('#ltrans').click(); assert.equal(await page.locator('.ltrans').count(), 0);
    await page.locator('#ltrans').click(); assert.equal(await page.locator('.ltrans').innerText(), 'Translation 2');
    assert.equal(translations, 2);
    await page.getByRole('button', { name: 'Make it simpler' }).click();
    await page.getByRole('button', { name: 'Show original' }).waitFor();
    assert.equal(await page.locator('.prose').innerText(), `Look at ${storyWords[1]}.`);
    assert.equal(await page.locator('.ltrans').count(), 0);
    await page.locator('.prose .tw').click();
    assert.equal(await page.locator('.peek b').textContent(), storyWords[1]);
    await page.locator('#ltrans').click();
    await page.getByText('Translation 3', { exact: true }).waitFor();
    await page.locator('#lsimplify').click();
    assert.equal(await page.locator('.ltrans').innerText(), 'Translation 2');
    await page.locator('#lsimplify').click();
    assert.equal(await page.locator('.ltrans').innerText(), 'Translation 3');
    assert.equal(rewrites, 1);
    await page.locator('#lskip').click();
    const phraseAudio = page.locator('.lphrase .spk');
    await phraseAudio.hover();
    assert.equal(await page.locator('.lback').isVisible(), false);
    await phraseAudio.click();
    assert.equal(await page.locator('#lshow').getAttribute('aria-expanded'), 'false');
    await page.locator('#lshow').click();
    assert.equal(await page.locator('.lback').getAttribute('aria-hidden'), 'false');
    for (let i = 0; i < storyWords.length; i++) await page.locator('#lnextc').click();
    await page.locator('#ltest').click();
    await page.getByText('Question 1: use ______ here.', { exact: true }).waitFor();
    assert.deepEqual(quizWords, storyWords);
    const pronunciation = page.locator('.choice-line .spk').first();
    const speaker = await pronunciation.boundingBox();
    const option = await page.locator('.choice').first().boundingBox();
    assert(speaker.x > option.x + option.width);
    await pronunciation.click();
    assert.equal(await page.locator('.choice:disabled').count(), 0);
    assert.equal(await page.evaluate(() => window.sceneSpeech.at(-1)), await pronunciation.getAttribute('data-say'));
    await page.locator('.choice').filter({ has: page.getByText(quizWords[0], { exact: true }) }).click();
    await page.locator('#qnext').click();
    await page.getByText('Question 2: use ______ here.', { exact: true }).waitFor();
    await page.locator('#qdone').click(); await page.locator('#review').waitFor();

    storyMode = 'invalid';
    await learn(); await page.locator('#lshow').waitFor();
    assert(failures.some(s => s.includes('Going straight to the cards')));
    await page.keyboard.press('Escape');
    quizError = true;
    await page.locator('#quizbtn').click(); await page.locator('#qstart').click(); await page.locator('.choice').first().waitFor();
    assert(failures.some(s => s.includes('Using your own examples')));
    await page.keyboard.press('Escape');

    // Navigation cancels a pending start, including repeated Enter while Start is disabled.
    storyMode = 'hold';
    const sent = page.waitForRequest(endpoint);
    await learn(); await sent;
    await page.keyboard.press('Enter'); await page.keyboard.press('Escape');
    await page.locator('#review').waitFor();
    const cancelled = page.waitForResponse(endpoint);
    releaseStory(); await cancelled;
    await page.waitForFunction(() => !document.querySelector('#conn').textContent.includes('Working'));
    assert.equal(await page.locator('#review').isVisible(), true);
    // Changing the controls on the *same* setup screen also retires that request.
    // Clicking the current option again must leave the running request alone.
    await page.locator('#quizbtn').click();
    quizError = false;
    for (const setting of ['scope', 'count', 'source']) {
      await page.locator('[data-f="all"]').click();
      await page.locator('[data-seg="qn"] [data-v="5"]').click();
      await page.locator('[data-seg="qsrc"] [data-v="ai"]').click();
      heldQuiz = new Promise(resolve => { finishQuiz = resolve; });
      const started = page.waitForRequest(endpoint);
      await page.locator('#qstart').click(); await started;
      await page.locator('[data-f="all"]').click();
      await page.locator('[data-seg="qn"] [data-v="5"]').click();
      assert.equal(await page.locator('#qstart').textContent(), 'Writing questions…');
      const control = setting === 'scope' ? '[data-f="cat"][data-c="spoken"]'
        : setting === 'count' ? '[data-seg="qn"] [data-v="10"]' : '[data-seg="qsrc"] [data-v="examples"]';
      await page.locator(control).click();
      assert.equal(await page.locator('#qstart').textContent(), 'Start', 'retire stale ' + setting);
      const finished = page.waitForResponse(endpoint);
      finishQuiz(); await finished; heldQuiz = null;
      await page.waitForFunction(() => !document.querySelector('#conn').textContent.includes('Working'));
      assert.equal(await page.locator('#qstart').isVisible(), true);
    }
    await page.keyboard.press('Escape');
    await page.locator('#review').waitFor();
    assert.equal(stories, 3);
    assert.equal(quizzes, 5);
  } finally {
    releaseTranslation(); releaseStory(); finishQuiz?.();
    await page.unroute(endpoint);
    page.off('dialog', remember);
  }
};
