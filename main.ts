import * as fs from 'fs';
import * as path from 'path';
import * as https from 'https';
import * as dotenv from 'dotenv';

// Load environment variables from .env file
dotenv.config();

/**
 * Structure of the input JSON file
 */
interface ConversationInput {
  metadata?: {
    step?: string;
    type?: string;
    timestamp?: string;
    extensionVersion?: string;
    provider?: string;
    model?: string;
    workspace?: string;
  };
  currentPrompt?: {
    userMessage: string;
    context?: any;
  };
  systemPrompt?: string;
  availableTools?: Array<any>;
  conversationHistory?: Array<{
    role: 'user' | 'assistant' | 'system';
    content: string;
  }>;
  // Support legacy format
  system?: string;
  messages?: Array<{
    role: 'user' | 'assistant';
    content: string;
  }>;
}

/**
 * Make HTTPS request to Claude API endpoint
 */
function makeApiRequest(apiKey: string, requestBody: any): Promise<any> {
  return new Promise((resolve, reject) => {
    const postData = JSON.stringify(requestBody);

    const options = {
      hostname: 'api.anthropic.com',
      port: 443,
      path: '/v1/messages',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'Content-Length': Buffer.byteLength(postData),
      },
    };

    const req = https.request(options, (res) => {
      let data = '';

      res.on('data', (chunk) => {
        data += chunk;
      });

      res.on('end', () => {
        if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
          try {
            resolve(JSON.parse(data));
          } catch (error) {
            reject(new Error(`Failed to parse response: ${error}`));
          }
        } else {
          reject(new Error(`API Error (${res.statusCode}): ${data}`));
        }
      });
    });

    req.on('error', (error) => {
      reject(error);
    });

    req.write(postData);
    req.end();
  });
}

/**
 * Main function to read JSON and interact with Claude API
 */
async function main() {
  // Start tracking total execution time
  const totalStartTime = Date.now();

  try {
    // Get JSON file path from command line arguments
    const args = process.argv.slice(2);
    if (args.length === 0) {
      console.error('Usage: ts-node main.ts <path-to-json-file>');
      console.error('Example: ts-node main.ts ./conversation.json');
      process.exit(1);
    }

    const jsonFilePath = path.resolve(args[0]);

    // Check if file exists
    if (!fs.existsSync(jsonFilePath)) {
      console.error(`Error: File not found at ${jsonFilePath}`);
      process.exit(1);
    }

    // Read and parse JSON file
    console.log(`Reading conversation from: ${jsonFilePath}`);
    const fileContent = fs.readFileSync(jsonFilePath, 'utf-8');
    const conversationInput: ConversationInput = JSON.parse(fileContent);

    // Extract messages from either format
    const messages = conversationInput.conversationHistory || conversationInput.messages;
    const systemPrompt = conversationInput.systemPrompt || conversationInput.system;

    // Validate input structure
    if (!messages || !Array.isArray(messages)) {
      console.error('Error: JSON must contain either "conversationHistory" or "messages" array');
      process.exit(1);
    }

    // Get API key from environment variable
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      console.error('Error: ANTHROPIC_API_KEY environment variable not set');
      console.error('Set it with: export ANTHROPIC_API_KEY="your-api-key"');
      process.exit(1);
    }

    console.log('\n--- Sending to Claude API Endpoint ---\n');
    console.log('Endpoint: https://api.anthropic.com/v1/messages');

    // Display metadata if available
    if (conversationInput.metadata) {
      console.log('\n--- Metadata ---');
      console.log('Step:', conversationInput.metadata.step);
      console.log('Timestamp:', conversationInput.metadata.timestamp);
      console.log('Extension Version:', conversationInput.metadata.extensionVersion);
      console.log('Provider:', conversationInput.metadata.provider);
      console.log('Model:', conversationInput.metadata.model);
      console.log('Workspace:', conversationInput.metadata.workspace);
      console.log('---');
    }

    // Prepare the API request body
    const requestBody: any = {
      model: 'claude-sonnet-4-5',
      max_tokens: 4096,
      messages: messages,
    };

    // Add system prompt if provided
    if (systemPrompt) {
      requestBody.system = systemPrompt;
      console.log('\nSystem Prompt:', systemPrompt);
      console.log('---');
    }

    // Display conversation history
    console.log('\nConversation History:');
    messages.forEach((msg, index) => {
      console.log(`\n[${index + 1}] ${msg.role.toUpperCase()}:`);
      console.log(msg.content);
    });

    console.log('\n--- Calling Claude API ---\n');

    // Start tracking API response time
    const apiStartTime = Date.now();

    // Call Claude API endpoint
    const response = await makeApiRequest(apiKey, requestBody);

    // Calculate API response time
    const apiEndTime = Date.now();
    const apiResponseTime = apiEndTime - apiStartTime;

    console.log('--- Claude\'s Response ---\n');

    // Extract and display the response
    if (response.content && response.content.length > 0) {
      const textContent = response.content
        .filter((block: any) => block.type === 'text')
        .map((block: any) => block.text)
        .join('\n');

      // Format response as role/content structure
      const formattedResponse = {
        role: 'assistant',
        content: textContent
      };

      console.log(JSON.stringify(formattedResponse, null, 2));

      // Display usage statistics
      console.log('\n--- API Usage Statistics ---');
      console.log(`Input tokens: ${response.usage.input_tokens}`);
      console.log(`Output tokens: ${response.usage.output_tokens}`);
      console.log(`Model: ${response.model}`);
      console.log(`Stop reason: ${response.stop_reason}`);

      // Display timing information
      console.log('\n--- Timing Statistics ---');
      console.log(`Claude API response time: ${(apiResponseTime / 1000).toFixed(2)}s (${apiResponseTime}ms)`);
    } else {
      console.log('No response content received from Claude.');
    }

    console.log('\n--- End of Response ---\n');

    // Calculate and display total execution time
    const totalEndTime = Date.now();
    const totalExecutionTime = totalEndTime - totalStartTime;
    console.log('--- Total Execution Time ---');
    console.log(`Total time: ${(totalExecutionTime / 1000).toFixed(2)}s (${totalExecutionTime}ms)\n`);

  } catch (error: any) {
    console.error('\nError occurred:');
    if (error instanceof SyntaxError) {
      console.error('Invalid JSON format in input file');
    } else {
      console.error(error.message || error);
    }
    process.exit(1);
  }
}

// Run the main function
main();
