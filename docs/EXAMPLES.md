# 📚 Usage Examples

Real-world examples of using your AI Code Assistant with OpenAI and Claude.

## 🎯 Quick Completions (Both Providers)

### Example 1: Function Completion

**What you type:**
```javascript
function validateEmail(
```

**AI suggests:**
```javascript
email) {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}
```

### Example 2: Class Creation

**What you type:**
```typescript
class UserManager {
  constructor(
```

**AI suggests:**
```typescript
private database: Database) {}

  async createUser(email: string, password: string): Promise<User> {
    const hashedPassword = await bcrypt.hash(password, 10);
    return this.database.users.create({
      email,
      password: hashedPassword
    });
  }
```

## 💬 Chat Examples

### OpenAI (Fast & Simple Tasks)

**You:** "Write a function to sort an array of objects by a property"

**OpenAI:**
```javascript
function sortByProperty(array, property, ascending = true) {
  return array.sort((a, b) => {
    if (ascending) {
      return a[property] > b[property] ? 1 : -1;
    } else {
      return a[property] < b[property] ? 1 : -1;
    }
  });
}

// Usage:
const users = [
  { name: "Alice", age: 30 },
  { name: "Bob", age: 25 }
];
sortByProperty(users, 'age'); // Sorts by age ascending
```

### Claude (Complex Reasoning)

**You:** "Design a rate limiter for an API with multiple tiers (free, premium, enterprise) that handles burst traffic"

**Claude:**
```typescript
/**
 * Multi-tier Rate Limiter with Burst Handling
 * 
 * Features:
 * - Tier-based limits (free/premium/enterprise)
 * - Token bucket algorithm for burst handling
 * - Sliding window for accurate rate limiting
 * - Redis-backed for distributed systems
 */

interface RateLimitTier {
  requestsPerMinute: number;
  burstCapacity: number;
  refillRate: number; // tokens per second
}

class RateLimiter {
  private tiers: Map<string, RateLimitTier> = new Map([
    ['free', { requestsPerMinute: 60, burstCapacity: 10, refillRate: 1 }],
    ['premium', { requestsPerMinute: 600, burstCapacity: 50, refillRate: 10 }],
    ['enterprise', { requestsPerMinute: 6000, burstCapacity: 200, refillRate: 100 }]
  ]);

  private buckets: Map<string, TokenBucket> = new Map();

  async checkLimit(userId: string, tier: string): Promise<boolean> {
    const tierConfig = this.tiers.get(tier);
    if (!tierConfig) throw new Error('Invalid tier');

    let bucket = this.buckets.get(userId);
    if (!bucket) {
      bucket = new TokenBucket(tierConfig);
      this.buckets.set(userId, bucket);
    }

    return bucket.consume();
  }
}

class TokenBucket {
  private tokens: number;
  private lastRefill: number;

  constructor(private config: RateLimitTier) {
    this.tokens = config.burstCapacity;
    this.lastRefill = Date.now();
  }

  consume(): boolean {
    this.refill();
    
    if (this.tokens >= 1) {
      this.tokens -= 1;
      return true;
    }
    
    return false;
  }

  private refill(): void {
    const now = Date.now();
    const timePassed = (now - this.lastRefill) / 1000; // seconds
    const tokensToAdd = timePassed * this.config.refillRate;
    
    this.tokens = Math.min(
      this.config.burstCapacity,
      this.tokens + tokensToAdd
    );
    
    this.lastRefill = now;
  }
}

// Usage:
const limiter = new RateLimiter();

// Free tier user
if (await limiter.checkLimit('user123', 'free')) {
  // Allow request
} else {
  // Return 429 Too Many Requests
}
```

## 🧠 Agentic Tasks (Claude Only)

### Example: Complex Refactoring

**You:** "Analyze this legacy code and refactor it using modern best practices, SOLID principles, and add comprehensive error handling"

**Claude breaks it down:**
```
Step 1: Analysis
- Identified 3 code smells
- Found 5 potential bugs
- Noted missing error handling

Step 2: Refactoring Plan
1. Extract business logic from UI
2. Implement dependency injection
3. Add error boundaries
4. Create unit tests

Step 3: Implementation
[Provides refactored code with explanations]

Step 4: Testing Strategy
[Suggests test cases]
```

### Example: Architecture Design

**You:** "Design a microservices architecture for an e-commerce platform with real-time inventory, payment processing, and order tracking"

**Claude provides:**
```
1. Service Breakdown:
   - User Service (Auth, Profile)
   - Product Service (Catalog, Search)
   - Inventory Service (Real-time stock)
   - Order Service (Order management)
   - Payment Service (Stripe, PayPal)
   - Notification Service (Email, SMS)

2. Communication Patterns:
   - REST for synchronous requests
   - Event bus (Kafka) for async updates
   - WebSocket for real-time inventory

3. Data Strategy:
   - PostgreSQL for transactional data
   - Redis for caching and sessions
   - Elasticsearch for product search

4. Implementation Details:
   [Provides code samples for each service]
```

## 🔧 Code Generation Command

### Example 1: Quick Utility

**Command:** `AI: Generate Code`
**Prompt:** "Create a debounce function"

**Generated:**
```typescript
function debounce<T extends (...args: any[]) => any>(
  func: T,
  wait: number
): (...args: Parameters<T>) => void {
  let timeout: NodeJS.Timeout | null = null;

  return function(...args: Parameters<T>) {
    if (timeout) clearTimeout(timeout);
    
    timeout = setTimeout(() => {
      func.apply(this, args);
    }, wait);
  };
}

// Usage:
const handleSearch = debounce((query: string) => {
  console.log('Searching for:', query);
}, 300);
```

### Example 2: Component Generation

**Command:** `AI: Generate Code`
**Prompt:** "Create a React modal component with TypeScript"

**Generated:**
```typescript
import React, { useEffect, useRef } from 'react';
import './Modal.css';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
}

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  children
}) => {
  const modalRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };

    if (isOpen) {
      document.addEventListener('keydown', handleEscape);
      document.body.style.overflow = 'hidden';
    }

    return () => {
      document.removeEventListener('keydown', handleEscape);
      document.body.style.overflow = 'unset';
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        ref={modalRef}
        className="modal-content"
        onClick={(e) => e.stopPropagation()}
      >
        {title && (
          <div className="modal-header">
            <h2>{title}</h2>
            <button onClick={onClose}>&times;</button>
          </div>
        )}
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
};
```

## 🎨 Context-Aware Assistance

### With File Selection

**Select this code:**
```python
def calculate_total(items):
    total = 0
    for item in items:
        total = total + item['price']
    return total
```

**Ask in chat:** "Optimize this for performance and add type hints"

**AI response:**
```python
from typing import List, Dict, Union

def calculate_total(items: List[Dict[str, Union[int, float]]]) -> float:
    """
    Calculate the total price of items.
    
    Args:
        items: List of dictionaries containing item information
        
    Returns:
        Total price as float
    """
    return sum(item['price'] for item in items)

# Even more optimized for large lists:
from functools import reduce
from operator import add

def calculate_total_optimized(items: List[Dict[str, Union[int, float]]]) -> float:
    return reduce(add, (item['price'] for item in items), 0)
```

## 🚀 Provider-Specific Features

### OpenAI: Best For

1. **Quick completions**
```javascript
// Type: const fetch
// Suggests: complete fetch implementation
```

2. **Standard patterns**
```javascript
// Type: async function getData
// Suggests: try-catch, error handling
```

3. **Common algorithms**
```javascript
// Type: function binarySearch
// Suggests: standard binary search
```

### Claude: Best For

1. **Complex algorithms**
```
"Implement A* pathfinding with heuristics"
→ Complete implementation with explanations
```

2. **Architecture decisions**
```
"Should I use microservices or monolith for this?"
→ Detailed pros/cons analysis with recommendations
```

3. **Code review**
```
"Review this code for security vulnerabilities"
→ Comprehensive security audit with fixes
```

4. **Multi-step tasks**
```
"Create a full CRUD API with auth, rate limiting, and tests"
→ Step-by-step implementation
```

## 💡 Pro Tips

### Tip 1: Be Specific

❌ **Bad:** "fix this"
✅ **Good:** "Add error handling for network failures and validate input parameters"

### Tip 2: Provide Context

❌ **Bad:** "make it faster"
✅ **Good:** "Optimize this function that processes 10,000+ records daily. Current bottleneck is the nested loops."

### Tip 3: Use Selection

✅ **Select code** → Ask in chat
The AI sees your code and gives better suggestions

### Tip 4: Switch Providers Based on Task

```
Simple task? → Use OpenAI (faster, cheaper)
Complex task? → Use Claude (better reasoning)
```

## 🎯 Real-World Workflows

### Workflow 1: Feature Development

1. **Generate boilerplate** (OpenAI)
   ```
   "Create a new React component with props and state"
   ```

2. **Add complex logic** (Claude)
   ```
   "Add form validation with async validation and debouncing"
   ```

3. **Generate tests** (Claude)
   ```
   "Create comprehensive unit tests for this component"
   ```

### Workflow 2: Bug Fixing

1. **Analyze** (Claude)
   ```
   Select buggy code → "What's wrong with this?"
   ```

2. **Get fix** (Either provider)
   ```
   "Fix this bug and explain why it happened"
   ```

3. **Add prevention** (Claude)
   ```
   "Add validation to prevent this bug in the future"
   ```

### Workflow 3: Code Review

1. **Security audit** (Claude)
   ```
   "Check for security vulnerabilities"
   ```

2. **Performance review** (Claude)
   ```
   "Identify performance bottlenecks"
   ```

3. **Apply fixes** (Either provider)
   ```
   "Implement the suggested improvements"
   ```

## 🎉 Success Stories

### Before:
```javascript
function getData() {
  fetch('https://api.example.com/data')
    .then(res => res.json())
    .then(data => console.log(data));
}
```

### After (with AI assistance):
```typescript
interface ApiResponse {
  data: Array<{ id: string; value: number }>;
  meta: { total: number; page: number };
}

async function getData(): Promise<ApiResponse | null> {
  try {
    const response = await fetch('https://api.example.com/data', {
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(5000)
    });
    
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }
    
    return await response.json();
  } catch (error) {
    console.error('Failed to fetch data:', error);
    return null;
  }
}
```

## 🚀 Start Experimenting!

Try these examples yourself:
1. Press `F5` to launch
2. Open a file or create new one
3. Start typing or open chat (`Cmd+Shift+I`)
4. Ask questions, generate code, get suggestions!

**Remember:** 
- OpenAI for speed
- Claude for depth
- Both for amazing results! 🎉




