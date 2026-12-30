// ===================================================================
// SCRIPT 1: Open Selected Projects in New Tabs
// ===================================================================
// Run this on the main projects list page

(function () {
    console.log('🔍 Identifying all selected projects...');
    
    // Get all selected/checked project rows
    const projectUrls = [...document.querySelectorAll('.rt-tr.mds-c-table__row--selected')]
        .map(row => row.querySelector('a.mds-c-text'))
        .filter(anchor => anchor)
        .map(anchor => anchor.href);
    
    console.log(`✅ Found ${projectUrls.length} selected projects. Opening in new tabs...`);
    
    // Open each project in a new tab
    projectUrls.forEach((url, index) => {
        setTimeout(() => {
            window.open(url, '_blank');
            console.log(`✅ Opened project ${index + 1}/${projectUrls.length}: ${url}`);
        }, index * 200); // Stagger opening by 200ms to avoid overwhelming browser
    });
    
    console.log('✅ All selected projects opened in new tabs!');
})();