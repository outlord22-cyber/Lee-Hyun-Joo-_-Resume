(async () => {
  const list = document.getElementById('board-posts');
  const endpoint = new URL('https://hyunjoo-plasma-portfolio.outgoinglatte8.chatgpt.site/api/public-board');
  endpoint.searchParams.set('board', list.dataset.board);

  function element(tag, value) {
    const node = document.createElement(tag);
    node.textContent = value;
    return node;
  }

  function postCard(post) {
    const url = new URL(post.url);
    if (url.protocol !== 'https:' || url.username || url.password ||
        ![post.date, post.title, post.summary].every(value => typeof value === 'string' && value.length)) {
      throw new Error('Invalid notice');
    }
    const article = document.createElement('article');
    article.className = 'board-post';
    const date = element('time', post.date);
    date.dateTime = post.date;
    const link = element('a', '원문 보기 · ' + url.hostname);
    link.href = url.href;
    article.append(date, element('h2', post.title), element('p', post.summary), link);
    return article;
  }

  try {
    const response = await fetch(endpoint, {credentials: 'omit'});
    if (!response.ok) throw new Error('Feed unavailable');
    const data = await response.json();
    if (data.board !== list.dataset.board || !Array.isArray(data.posts)) throw new Error('Invalid feed');
    const cards = data.posts.map(postCard);
    list.replaceChildren(...(cards.length ? cards : [element('p', '아직 게시된 알림이 없습니다.')]));
  } catch {
    document.getElementById('board-status').textContent = '최신 알림을 불러오지 못해 마지막으로 저장한 목록을 표시합니다.';
  }
})();
