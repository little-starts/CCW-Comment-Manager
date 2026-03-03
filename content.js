// Content Script for CCW Comment Manager

let selectedComments = new Set();
let isProcessing = false;

// --- UI Injection ---

function createCheckbox() {
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.className = 'ccw-comment-checkbox';
  checkbox.addEventListener('change', (e) => {
    const commentItem = e.target.closest('.c-comment-item');
    if (e.target.checked) {
      selectedComments.add(commentItem);
    } else {
      selectedComments.delete(commentItem);
    }
    updateFloatingMenu();
  });
  return checkbox;
}

function injectCheckboxes() {
  const comments = document.querySelectorAll('.c-comment-item.dark');
  comments.forEach(comment => {
    const authorContent = comment.querySelector('.c-author-content');
    if (authorContent && !authorContent.querySelector('.ccw-comment-checkbox')) {
      // Ensure relative positioning for parent
      if (getComputedStyle(authorContent).position === 'static') {
        authorContent.style.position = 'relative';
      }
      const checkbox = createCheckbox();
      authorContent.appendChild(checkbox);
    }
  });
}

// Observer for dynamic content
const observer = new MutationObserver((mutations) => {
  let shouldInject = false;
  for (const mutation of mutations) {
    if (mutation.addedNodes.length) {
      shouldInject = true;
      break;
    }
  }
  if (shouldInject) {
    injectCheckboxes();
  }
});

observer.observe(document.body, { childList: true, subtree: true });

// --- Floating Menu ---

const menu = document.createElement('div');
menu.className = 'ccw-floating-menu';
menu.style.display = 'none';
menu.innerHTML = `
  <div class="ccw-menu-btn" data-action="collapse">折叠</div>
  <div class="ccw-menu-btn" data-action="pin">置顶</div>
  <div class="ccw-menu-btn delete" data-action="delete">删除</div>
`;
document.body.appendChild(menu);

menu.addEventListener('click', (e) => {
  if (isProcessing) return;
  const action = e.target.dataset.action;
  if (action) {
    handleAction(action);
  }
});

function updateFloatingMenu() {
  if (selectedComments.size > 0 && !isProcessing) {
    menu.style.display = 'flex';
  } else {
    menu.style.display = 'none';
  }
}

// --- Progress Bar ---

const progressBarContainer = document.createElement('div');
progressBarContainer.className = 'ccw-progress-container';
progressBarContainer.innerHTML = `
  <div class="ccw-progress-text">Ready</div>
  <div class="ccw-progress-bar-bg">
    <div class="ccw-progress-bar-fill"></div>
  </div>
`;
document.body.appendChild(progressBarContainer);

function updateProgress(current, total, actionName) {
  const text = progressBarContainer.querySelector('.ccw-progress-text');
  const fill = progressBarContainer.querySelector('.ccw-progress-bar-fill');
  
  progressBarContainer.style.display = 'block';
  text.textContent = `${actionName} ${current}/${total}...`;
  const percentage = (current / total) * 100;
  fill.style.width = `${percentage}%`;

  if (current >= total) {
    setTimeout(() => {
      progressBarContainer.style.display = 'none';
      fill.style.width = '0%';
    }, 2000);
  }
}

// --- Action Handling ---

async function handleAction(action) {
  isProcessing = true;
  menu.style.display = 'none';
  const comments = Array.from(selectedComments);
  const total = comments.length;
  
  // Map action to text for logging/progress
  const actionMap = {
    'delete': 'Deleting',
    'pin': 'Pinning',
    'collapse': 'Collapsing'
  };

  for (let i = 0; i < total; i++) {
    updateProgress(i + 1, total, actionMap[action]);
    const comment = comments[i];
    
    try {
      if (action === 'delete') {
        await processDelete(comment);
      } else if (action === 'pin') {
        await processMenuAction(comment, '置顶');
      } else if (action === 'collapse') {
        await processMenuAction(comment, '折叠');
      }
      
      // Remove from selection and uncheck
      const checkbox = comment.querySelector('.ccw-comment-checkbox');
      if (checkbox) checkbox.checked = false;
      selectedComments.delete(comment);
      
    } catch (err) {
      console.error(`Error processing ${action} for comment:`, err);
    }

    // 0.3s delay between actions
    await new Promise(resolve => setTimeout(resolve, 300));
  }

  isProcessing = false;
  updateFloatingMenu();
}

// Helper to find element by text
function findElementByText(root, selector, text) {
  const elements = root.querySelectorAll(selector);
  for (const el of elements) {
    if (el.textContent.trim().includes(text)) {
      return el;
    }
  }
  return null;
}

// Helper to open dropdown
async function openDropdown(comment) {
  // Find the reply button/control that opens the menu
  // Based on HTML: <div class="c-reply-btn"><svg ...></svg>...</div>
  // The menu is inside <div class="c-displayNone dark">...<ul class="c-list">
  
  // We need to find the trigger. It seems to be the last .c-reply-btn in .c-reply-control
  const replyControl = comment.querySelector('.c-reply-control');
  if (!replyControl) throw new Error("Reply control not found");

  // The structure is:
  // .c-reply-control
  //   span (time)
  //   div
  //     span (reply)
  //     span (0)
  //     div.c-reply-btn  <-- This one likely contains the menu
  
  const replyBtns = replyControl.querySelectorAll('.c-reply-btn');
  const menuBtn = replyBtns[replyBtns.length - 1]; // Assuming the last one is the menu trigger

  if (!menuBtn) throw new Error("Menu button not found");
  
  menuBtn.click();
  
  // Wait for menu to appear
  // The menu is inside the button: <div class="c-displayNone dark">...</div>
  // When clicked, c-displayNone likely changes or a modal is attached.
  // Wait for .c-list to be visible or present
  
  await new Promise(resolve => setTimeout(resolve, 300)); // Increased wait time
  
  return menuBtn; // Return context if needed
}

async function processMenuAction(comment, actionText) {
  await openDropdown(comment);
  
  // Find the option
  // Values: 2=置顶, 3=折叠, 1=删除
  const options = comment.querySelectorAll('.c-list li');
  let targetOption = null;
  
  for (const opt of options) {
    if (opt.textContent.trim() === actionText) {
      targetOption = opt;
      break;
    }
  }
  
  if (targetOption) {
    targetOption.click();
  } else {
    console.warn(`Option ${actionText} not found`);
  }
}

async function processDelete(comment) {
  // 1. Open menu and click Delete
  await processMenuAction(comment, '删除');
  
  // 2. Wait for Modal
  // Modal selector: Specific one to avoid matching wrong modals
  const modalSelector = '.rd-modal-container.rd-modal-dark-container.modal-container-M.c-report-modal-container';
  console.log("Waiting for modal...");
  await waitForElement(modalSelector, 3000);

  // 等待弹窗动画完成和内容加载
  console.log("Waiting for modal animation...");
  await new Promise(resolve => setTimeout(resolve, 500));
  
  const modals = document.querySelectorAll(modalSelector);
  const modal = modals[modals.length - 1];
  if (!modal) throw new Error("Modal not found");
  // 3. Select "Delete current comment"
  // .c-report-content-radio containing "删除当前评论"
  // 等待选项加载出来
  console.log("Waiting for radio options...");
  await waitForElement('.c-report-content-radio', 3000);

  const radios = modal.querySelectorAll('.c-report-content-radio');
  let deleteCurrentRadio = null;
  
  for (const radio of radios) {
    if (radio.textContent.includes('删除当前评论')) {
      deleteCurrentRadio = radio;
      break;
    }
  }
  
  if (deleteCurrentRadio) {
    deleteCurrentRadio.click();
  } else {
    throw new Error("Radio 'Delete current comment' not found");
  }
  
  // 等待选中状态生效
  await new Promise(resolve => setTimeout(resolve, 300));

  // 4. Click Confirm using Debugger
  // Button: .rd-modal-footer button.btn-primary-2CEZZ
  // Or text "确认"
  
  const buttons = modal.querySelectorAll('button');
  let confirmBtn = null;
  for (const btn of buttons) {
    if (btn.textContent.includes('确认')) {
      confirmBtn = btn;
      break;
    }
  }
  
  if (!confirmBtn) throw new Error("Confirm button not found");
  
  // Get coordinates
  const rect = confirmBtn.getBoundingClientRect();
  const x = rect.left + (rect.width / 2);
  const y = rect.top + (rect.height / 2);
  
  // Send to background
  await new Promise((resolve, reject) => {
    // 检查插件上下文是否有效
    if (!chrome || !chrome.runtime || !chrome.runtime.sendMessage) {
      const errorMsg = "插件上下文已失效（可能是插件已更新或重新加载），请刷新页面后重试。";
      alert(errorMsg);
      return reject(new Error(errorMsg));
    }

    try {
      chrome.runtime.sendMessage({
        type: 'debuggerClick',
        x: x,
        y: y
      }, (response) => {
        if (chrome.runtime.lastError) {
          // 处理常见的上下文失效错误
          if (chrome.runtime.lastError.message && chrome.runtime.lastError.message.includes("Extension context invalidated")) {
             alert("插件连接已断开，请刷新页面。");
          }
          reject(chrome.runtime.lastError);
        } else if (response && response.success) {
          resolve();
        } else {
          reject(new Error(response ? response.error : 'Unknown error'));
        }
      });
    } catch (e) {
      // 捕获同步错误（如 context invalidated）
      const errorMsg = "调用插件失败，请刷新页面重试: " + e.message;
      alert(errorMsg);
      reject(e);
    }
  });

  await new Promise(resolve => setTimeout(resolve, 700));
}

function waitForElement(selector, timeout = 2000) {
  return new Promise((resolve, reject) => {
    if (document.querySelector(selector)) {
      return resolve(document.querySelector(selector));
    }

    const observer = new MutationObserver((mutations) => {
      if (document.querySelector(selector)) {
        observer.disconnect();
        resolve(document.querySelector(selector));
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true
    });

    setTimeout(() => {
      observer.disconnect();
      // Don't reject, just resolve null to avoid crashing the whole batch
      resolve(null);
    }, timeout);
  });
}

// Initial injection
injectCheckboxes();

// --- Message Listener for Popup Interaction ---
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.type === 'getComments') {
    const comments = getAllComments();
    sendResponse({ comments });
  } else if (request.type === 'highlightComment') {
    highlightComment(request.id);
    sendResponse({ success: true });
  } else if (request.type === 'selectComments') {
    selectComments(request.ids);
    sendResponse({ success: true });
  } else if (request.type === 'deselectComments') {
    deselectComments(request.ids);
    sendResponse({ success: true });
  } else if (request.type === 'startAutoLoad') {
    autoLoadComments(request.targetDate).then((count) => {
        sendResponse({ success: true, count: count });
    }).catch((err) => {
        console.error(err);
        sendResponse({ success: false, error: err.message });
    });
    return true; // Async response
  }
  return true; // Keep channel open for async response
});

// --- Auto Load Logic ---

async function autoLoadComments(targetDateStr) {
    if (isProcessing) throw new Error("正在执行其他操作，请稍后再试");
    isProcessing = true;
    const targetDate = new Date(targetDateStr);
    const targetDateStart = new Date(targetDate);
    targetDateStart.setHours(0, 0, 0, 0);

    const previousDayEnd = new Date(targetDateStart);
    previousDayEnd.setDate(previousDayEnd.getDate() - 1);
    previousDayEnd.setHours(23, 59, 59, 999);
    
    console.log(`Auto Load Started. Target: ${targetDateStr}. Stop when comment time < ${previousDayEnd.toLocaleString()}`);

    let attempts = 0;
    const maxAttempts = 600;
    let initialCount = document.querySelectorAll('.c-comment-item.dark').length;

    updateProgress(0, maxAttempts, "Loading History");

    while (attempts < maxAttempts) {
        attempts++;
        
        // Check if we should stop based on time
        const shouldContinue = checkLastCommentTime(previousDayEnd);
        if (!shouldContinue) {
            console.log("Reached target date. Stopping.");
            break;
        }

        // Click load more
        const clicked = clickLoadMore();
        if (!clicked) {
            console.log("No 'Load More' button found or end of list.");
            break;
        }

        // Wait for load
        updateProgress(attempts, maxAttempts, "Loading History");
        await new Promise(r => setTimeout(r, 500)); // Wait 0.5s for load
    }

    const finalCount = document.querySelectorAll('.c-comment-item.dark').length;
    isProcessing = false;
    updateFloatingMenu(); // Re-enable menu
    
    // Inject checkboxes for new comments
    injectCheckboxes();
    
    // Hide progress bar explicitly
    progressBarContainer.style.display = 'none';
    const fill = progressBarContainer.querySelector('.ccw-progress-bar-fill');
    if (fill) fill.style.width = '0%';

    return finalCount - initialCount;
}

function clickLoadMore() {
    const moreBtn = document.querySelector('.c-more');
    if (moreBtn) {
        // Sometimes the click needs to be on the parent or specific element
        moreBtn.click();
        return true;
    }
    // Fallback: try finding by text
    const buttons = document.querySelectorAll('div, span'); // Broad search?
    for (const btn of buttons) {
        if (btn.textContent.trim() === '加载更多' && btn.offsetParent !== null) { // Visible
            btn.click();
            return true;
        }
    }
    return false;
}

function parseRelativeTime(timeStr) {
    if (!timeStr) return new Date();
    
    // Parse "28分钟前", "2小时前"

    
    const now = new Date();
    
    const minMatch = timeStr.match(/(\d+)\s*分钟前/);
    if (minMatch) {
        const num = parseInt(minMatch[1], 10);
        now.setMinutes(now.getMinutes() - num);
        return now;
    }
    
    const hourMatch = timeStr.match(/(\d+)\s*小时前/);
    if (hourMatch) {
        const num = parseInt(hourMatch[1], 10);
        now.setHours(now.getHours() - num);
        return now;
    }

    const dayMatch = timeStr.match(/(\d+)\s*天前/);
    if (dayMatch) {
        const num = parseInt(dayMatch[1], 10);
        now.setDate(now.getDate() - num);
        return now;
    }
    
    // Handle "昨天", "前天"
    // Try native parse
    const parsed = Date.parse(timeStr);
    if (!isNaN(parsed)) {
        return new Date(parsed);
    }
    
    // If we can't parse, default to current time
    return now; 
}

function checkLastCommentTime(cutoffDate) {
    const comments = document.querySelectorAll('.c-comment-item.dark');
    if (!comments.length) return true;
    
    const lastComment = comments[comments.length - 1];
    const timeEl = lastComment.querySelector('.c-reply-control-time');
    
    if (!timeEl) return true; // Can't find time, keep loading?
    
    const timeStr = timeEl.textContent.trim();
    const lastDate = parseRelativeTime(timeStr);
    return lastDate >= cutoffDate;
}

function getAllComments() {
  const comments = document.querySelectorAll('.c-comment-item.dark');
  const result = [];
  comments.forEach((comment, index) => {
    // Ensure ID
    let id = comment.dataset.ccwId;
    if (!id) {
      id = 'ccw-' + index + '-' + Date.now();
      comment.dataset.ccwId = id;
    }

    // Extract info
    // Try to find author and content
    let author = "未知用户";
    const authorEl = comment.querySelector('.c-author-name') || comment.querySelector('.user-name') || comment.querySelector('a');
    if (authorEl) author = authorEl.textContent.trim();

    // Content structure assumption: .c-comment-content or just text
    let content = "";
    const contentEl = comment.querySelector('.c-comment-content') || comment.querySelector('.content-text');
    if (contentEl) {
        content = contentEl.textContent.trim();
    } else {
        // Fallback: try to get text from c-author-content excluding author name
        if (ac) {
             // Clone node to avoid modifying DOM
             const clone = ac.cloneNode(true);
             // Remove author name if possible
             const authorInClone = clone.querySelector('.c-author-name') || clone.querySelector('.user-name') || clone.querySelector('a');
             if (authorInClone) authorInClone.remove();
             // Remove checkbox
             const checkboxInClone = clone.querySelector('.ccw-comment-checkbox');
             if (checkboxInClone) checkboxInClone.remove();
             
             content = clone.textContent.trim();
        }
    }

    // Checkbox status
    const checkbox = comment.querySelector('.ccw-comment-checkbox');
    const isChecked = checkbox ? checkbox.checked : false;

    result.push({
      id: id,
      author: author,
      content: content,
      isChecked: isChecked
    });
  });
  return result;
}

function highlightComment(id) {
  const comment = document.querySelector(`.c-comment-item.dark[data-ccw-id="${id}"]`);
  if (comment) {
    comment.scrollIntoView({ behavior: 'smooth', block: 'center' });
    // Add highlight class
    comment.classList.add('ccw-highlight');
    // Also highlight parent if needed, but class on comment item should be enough if css matches
    
    // Remove after 2s
    setTimeout(() => {
      comment.classList.remove('ccw-highlight');
    }, 2000);
  }
}

function selectComments(ids) {
  const idsSet = new Set(ids);
  const comments = document.querySelectorAll('.c-comment-item.dark');
  comments.forEach(comment => {
    if (idsSet.has(comment.dataset.ccwId)) {
      const checkbox = comment.querySelector('.ccw-comment-checkbox');
      if (checkbox && !checkbox.checked) {
        checkbox.checked = true;
        // Manually trigger logic
        selectedComments.add(comment);
      }
    }
  });
  updateFloatingMenu();
}

function deselectComments(ids) {
  const idsSet = new Set(ids);
  const comments = document.querySelectorAll('.c-comment-item.dark');
  comments.forEach(comment => {
    if (idsSet.has(comment.dataset.ccwId)) {
      const checkbox = comment.querySelector('.ccw-comment-checkbox');
      if (checkbox && checkbox.checked) {
        checkbox.checked = false;
        // Manually trigger logic
        selectedComments.delete(comment);
      }
    }
  });
  updateFloatingMenu();
}
