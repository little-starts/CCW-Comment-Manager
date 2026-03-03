document.addEventListener('DOMContentLoaded', async () => {
  const searchInput = document.getElementById('searchInput');
  const batchSelectBtn = document.getElementById('batchSelectBtn');
  const batchDeselectBtn = document.getElementById('batchDeselectBtn');
  const resultList = document.getElementById('resultList');

  let allComments = [];
  let filteredComments = [];
  let selectedIds = new Set();

  // Helper to get active tab
  async function getActiveTab() {
    const tabs = await chrome.tabs.query({active: true, currentWindow: true});
    return tabs[0];
  }

  // Initial load
  try {
    const tab = await getActiveTab();
    if (tab) {
        chrome.tabs.sendMessage(tab.id, {type: 'getComments'}, (response) => {
            if (chrome.runtime.lastError) {
                console.error(chrome.runtime.lastError);
                resultList.innerHTML = '<li class="no-results">无法连接到页面，请确保在 ccw.site 页面上使用。</li>';
                return;
            }
            if (response && response.comments) {
                allComments = response.comments;
                filteredComments = allComments;
                renderList();
            } else {
                resultList.innerHTML = '<li class="no-results">未找到评论或加载失败。</li>';
            }
        });
    }
  } catch (e) {
    console.error(e);
    resultList.innerHTML = '<li class="no-results">发生错误: ' + e.message + '</li>';
  }

  // Search
  searchInput.addEventListener('input', (e) => {
    const query = e.target.value.toLowerCase().trim();
    if (!query) {
        filteredComments = allComments;
    } else {
        filteredComments = allComments.filter(c => 
            (c.author && c.author.toLowerCase().includes(query)) || 
            (c.content && c.content.toLowerCase().includes(query))
        );
    }
    renderList();
  });

  // Quick Input Buttons
  const quickBtns = document.querySelectorAll('.quick-btn');
  quickBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const text = btn.getAttribute('data-text');
      searchInput.value = text;
      // Trigger search logic manually
      searchInput.dispatchEvent(new Event('input'));
    });
  });

  function renderList() {
    resultList.innerHTML = '';
    
    if (filteredComments.length === 0) {
        resultList.innerHTML = '<li class="no-results">没有找到相关评论</li>';
        return;
    }

    // Limit rendering for performance
    const commentsToShow = filteredComments.slice(0, 500); 

    commentsToShow.forEach(comment => {
        const li = document.createElement('li');
        li.className = 'comment-item';
        if (selectedIds.has(comment.id)) {
            li.classList.add('active');
        }

        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.className = 'comment-checkbox';
        checkbox.checked = selectedIds.has(comment.id);
        
        // Checkbox click
        checkbox.addEventListener('click', (e) => {
            e.stopPropagation(); // Prevent triggering item click
            toggleSelection(comment.id);
        });

        const contentDiv = document.createElement('div');
        contentDiv.className = 'comment-content';
        contentDiv.title = '点击跳转到评论';
        
        const authorDiv = document.createElement('div');
        authorDiv.className = 'comment-author';
        authorDiv.textContent = comment.author;

        const textDiv = document.createElement('div');
        textDiv.className = 'comment-text';
        // textDiv.textContent = comment.content;
        
        // Tag processing
        const tags = [
            { text: '特别推荐', class: 'recommend' },
            { text: 'BUG反馈', class: 'bug' },
            { text: '游戏建议', class: 'suggestion' }
        ];
        
        let contentHtml = '';
        let currentText = comment.content;
        let matchFound = true;
        
        // Loop to find all consecutive tags at the beginning
        while (matchFound) {
            matchFound = false;
            for (const tag of tags) {
                if (currentText.startsWith(tag.text)) {
                    contentHtml += `<span class="badge ${tag.class}">${tag.text}</span>`;
                    currentText = currentText.substring(tag.text.length).trimStart();
                    matchFound = true;
                    // Don't break here, because we want to prioritize longer matches if any? 
                    // But here tags are distinct. 
                    // However, if we match one, we should restart check for next potential tag from the new start.
                    break; 
                }
            }
        }
        
        // Escape remaining text to prevent XSS
        const escapedText = currentText
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");
            
        contentHtml += escapedText;
        textDiv.innerHTML = contentHtml;

        contentDiv.appendChild(authorDiv);
        contentDiv.appendChild(textDiv);

        // Item click (Content) -> Highlight
        contentDiv.addEventListener('click', async () => {
            const tab = await getActiveTab();
            if (tab) {
                chrome.tabs.sendMessage(tab.id, {type: 'highlightComment', id: comment.id});
            }
        });

        li.appendChild(checkbox);
        li.appendChild(contentDiv);
        resultList.appendChild(li);
    });
    
    if (filteredComments.length > 500) {
        const moreLi = document.createElement('li');
        moreLi.className = 'no-results';
        moreLi.textContent = `还有 ${filteredComments.length - 500} 条结果未显示...`;
        resultList.appendChild(moreLi);
    }
  }

  function toggleSelection(id) {
    // Toggle selection
    if (selectedIds.has(id)) {
        selectedIds.delete(id);
    } else {
        selectedIds.add(id);
    }
    renderList();
  }

  // Batch Select
  batchSelectBtn.addEventListener('click', async () => {
    const tab = await getActiveTab();
    if (!tab) return;

    let idsToProcess = [];
    if (selectedIds.size > 0) {
        idsToProcess = Array.from(selectedIds);
    } else {
        idsToProcess = filteredComments.map(c => c.id);
    }

    if (idsToProcess.length === 0) return;

    chrome.tabs.sendMessage(tab.id, {type: 'selectComments', ids: idsToProcess});
    
    selectedIds.clear();
    renderList();
  });

  // Batch Deselect
  batchDeselectBtn.addEventListener('click', async () => {
    const tab = await getActiveTab();
    if (!tab) return;

    let idsToProcess = [];
    if (selectedIds.size > 0) {
        idsToProcess = Array.from(selectedIds);
    } else {
        idsToProcess = filteredComments.map(c => c.id);
    }

    if (idsToProcess.length === 0) return;

    chrome.tabs.sendMessage(tab.id, {type: 'deselectComments', ids: idsToProcess});
    
    selectedIds.clear();
    renderList();
  });

  // Auto Load
  const autoLoadBtn = document.getElementById('autoLoadBtn');
  const targetDateInput = document.getElementById('targetDateInput');

  // Set default date to yesterday
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  targetDateInput.valueAsDate = yesterday;

  autoLoadBtn.addEventListener('click', async () => {
    const dateVal = targetDateInput.value;
    if (!dateVal) {
        alert('请先选择日期');
        return;
    }

    const tab = await getActiveTab();
    if (!tab) return;

    autoLoadBtn.disabled = true;
    autoLoadBtn.textContent = '加载中...';

    chrome.tabs.sendMessage(tab.id, {type: 'startAutoLoad', targetDate: dateVal}, (response) => {
        autoLoadBtn.disabled = false;
        autoLoadBtn.textContent = '加载';
        
        if (chrome.runtime.lastError) {
            console.error(chrome.runtime.lastError);
            alert('操作失败: ' + chrome.runtime.lastError.message);
            return;
        }

        if (response && response.success) {
            // Reload comments list
            chrome.tabs.sendMessage(tab.id, {type: 'getComments'}, (resp) => {
                if (resp && resp.comments) {
                    allComments = resp.comments;
                    filteredComments = allComments;
                    renderList();
                    const count = response.count || 0;
                    alert(`加载完成，共加载 ${count} 条评论`);
                }
            });
        } else {
            alert('加载失败或被中止');
        }
    });
  });

});
