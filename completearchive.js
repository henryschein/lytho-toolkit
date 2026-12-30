// ===================================================================
// SCRIPT 2: Complete and Archive Current Project
// ===================================================================
// Run this on EACH individual project page

(async function () {
    console.log('🚀 Starting complete and archive process...');
    
    // Function to check all unchecked checkboxes (scaffold cards)
    function checkAllCheckboxes() {
        const checkboxes = [...document.querySelectorAll('ul.mds-c-scaffold-cards input[aria-checked="false"]')];
        if (checkboxes.length > 0) {
            console.log(`❗ Found ${checkboxes.length} unchecked checkboxes, clicking them...`);
            checkboxes.forEach(cb => cb.click());
            return true;
        }
        return false;
    }
    
    // Function to find and check all unchecked tasks
    function checkAllTasks() {
        const taskToggles = [...document.querySelectorAll('label.mds-c-toggle[data-testid="task-chircle"]')];
        const uncheckedTasks = taskToggles.filter(label => {
            const checkbox = label.querySelector('input[type="checkbox"]');
            return checkbox && !checkbox.checked;
        });
        
        if (uncheckedTasks.length > 0) {
            console.log(`❗ Found ${uncheckedTasks.length} unchecked tasks, checking them...`);
            uncheckedTasks.forEach(label => {
                const checkbox = label.querySelector('input[type="checkbox"]');
                if (checkbox) {
                    checkbox.click();
                }
            });
            return uncheckedTasks.length;
        }
        return 0;
    }
    
    // Function to archive individual tasks
    function archiveTask(taskElement) {
        return new Promise((resolve) => {
            // Find the ellipsis button for this specific task
            const ellipsisBtn = taskElement.querySelector('button[data-testid="task-ellipsis-menu"]');
            
            if (ellipsisBtn) {
                ellipsisBtn.click();
                console.log('✅ Opened task ellipsis menu');
                
                setTimeout(() => {
                    const archiveBtn = document.querySelector('button[data-tracking="task-menu-archive"]');
                    if (archiveBtn) {
                        archiveBtn.click();
                        console.log('✅ Task archive button clicked');
                        setTimeout(resolve, 500);
                    } else {
                        console.warn('⚠ Task archive button not found');
                        resolve();
                    }
                }, 500);
            } else {
                console.warn('⚠ Task ellipsis menu button not found');
                resolve();
            }
        });
    }
    
    // Function to archive all completed tasks
    async function archiveAllCompletedTasks() {
        const taskToggles = [...document.querySelectorAll('label.mds-c-toggle[data-testid="task-chircle"]')];
        const completedTasks = taskToggles.filter(label => {
            const checkbox = label.querySelector('input[type="checkbox"]');
            return checkbox && checkbox.checked;
        });
        
        console.log(`📦 Found ${completedTasks.length} completed tasks to archive`);
        
        for (const taskLabel of completedTasks) {
            // Find the parent task element
            const taskElement = taskLabel.closest('[data-testid*="task"]') || taskLabel.closest('li') || taskLabel.closest('div[class*="task"]');
            if (taskElement) {
                await archiveTask(taskElement);
            }
        }
        
        console.log('✅ All completed tasks archived');
    }
    
    // Function to mark project as completed
    function markAsCompleted() {
        return new Promise((resolve) => {
            const statusButton = document.querySelector('button[data-testid="project-details-project-status"]');
            
            if (statusButton?.textContent.toLowerCase().includes('completed')) {
                console.log('✅ Already marked as completed');
                resolve();
                return;
            }
            
            if (statusButton) {
                statusButton.click();
                
                setTimeout(() => {
                    const completedOption = [...document.querySelectorAll('li.mds-c-menu__item button.mds-c-menu__action')]
                        .find(btn => btn.textContent.toLowerCase().includes('completed'));
                    
                    if (completedOption) {
                        completedOption.click();
                        console.log('✅ Completed selected');
                        
                        // Click "Complete Request" button if it exists
                        setTimeout(() => {
                            const completeBtn = document.querySelector('button[form="request-complete-form"]');
                            if (completeBtn) {
                                completeBtn.click();
                                console.log('✅ Complete Request button clicked');
                            }
                            resolve();
                        }, 500);
                    } else {
                        resolve();
                    }
                }, 500);
            } else {
                resolve();
            }
        });
    }
    
    // Function to archive the project
    function archiveProject() {
        return new Promise((resolve) => {
            const ellipsisBtn = document.querySelector('button[data-testid="project-details-ellipsis-menu"]');
            
            if (ellipsisBtn) {
                ellipsisBtn.click();
                console.log('✅ Opened ellipsis menu');
                
                setTimeout(() => {
                    const archiveBtn = document.querySelector('button[data-tracking="project-details-project-menu-archive"]');
                    if (archiveBtn) {
                        archiveBtn.click();
                        console.log('✅ Archive button clicked');
                        resolve();
                    } else {
                        console.warn('⚠ Archive button not found');
                        resolve();
                    }
                }, 500);
            } else {
                console.warn('⚠ Ellipsis menu button not found');
                resolve();
            }
        });
    }
    
    // Main execution flow
    try {
        // Step 1: Check all checkboxes (scaffold cards)
        console.log('📝 Step 1: Checking all checkboxes...');
        checkAllCheckboxes();
        await new Promise(resolve => setTimeout(resolve, 1000));
        
        // Step 2: Check all unchecked tasks
        console.log('📝 Step 2: Checking all unchecked tasks...');
        const uncheckedCount = checkAllTasks();
        if (uncheckedCount > 0) {
            await new Promise(resolve => setTimeout(resolve, 1000));
        }
        
        // Step 3: Archive all completed tasks
        console.log('📝 Step 3: Archiving all completed tasks...');
        await archiveAllCompletedTasks();
        await new Promise(resolve => setTimeout(resolve, 1000));
        
        // Step 4: Mark project as completed
        console.log('📝 Step 4: Marking project as completed...');
        await markAsCompleted();
        await new Promise(resolve => setTimeout(resolve, 1000));
        
        // Step 5: Verify all checkboxes are still checked
        console.log('📝 Step 5: Verifying checkboxes...');
        checkAllCheckboxes();
        await new Promise(resolve => setTimeout(resolve, 500));
        
        // Step 6: Archive the project
        console.log('📝 Step 6: Archiving project...');
        await archiveProject();
        
        console.log('✅ Process complete! This tab should close or redirect soon.');
        
    } catch (error) {
        console.error('❌ Error during process:', error);
    }
})();