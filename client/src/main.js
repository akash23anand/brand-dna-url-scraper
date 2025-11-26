// Test if basic JavaScript works
console.log("Brand DNA URL Scraper starting...");

// Create app without React first
const rootElement = document.getElementById("root");
if (rootElement) {
  rootElement.innerHTML = `
    <div style="padding: 20px; color: white; background-color: #333; font-family: Space Grotesk, sans-serif;">
      <h1>Brand DNA URL Scraper</h1>
      <p>JavaScript is working!</p>
      <p>Vite is serving modules correctly.</p>
      <button id="load-react" style="padding: 10px 20px; margin: 10px 0; background: #007bff; color: white; border: none; border-radius: 4px; cursor: pointer;">
        Load React
      </button>
      <div id="react-content"></div>
    </div>
  `;
  
  // Add React loading button
  document.getElementById('load-react').addEventListener('click', async () => {
    try {
      console.log("Loading React modules...");
      
      // Dynamic imports to test if Vite transforms them
      const [{ createElement, useState }, { createRoot }] = await Promise.all([
        import('react'),
        import('react-dom/client')
      ]);
      
      console.log("React loaded successfully!", { createElement, createRoot, useState });
      
      const App = () => {
        const [count, setCount] = useState(0);
        return createElement('div', {
          style: { margin: '20px 0', padding: '15px', backgroundColor: '#f8f9fa', borderRadius: '8px' }
        }, 
          createElement('h3', null, 'React Component Loaded Successfully!'),
          createElement('p', null, 'React modules are working with Vite.'),
          createElement('button', {
            style: { padding: '8px 16px', margin: '5px', background: '#28a745', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' },
            onClick: () => setCount(count + 1)
          }, `Clicked ${count} times`)
        );
      };
      
      const reactRoot = createRoot(document.getElementById('react-content'));
      reactRoot.render(createElement(App));
      
      console.log("React app rendered successfully!");
      
    } catch (error) {
      console.error("Failed to load React:", error);
    }
  });
} else {
  console.error("Root element not found");
}