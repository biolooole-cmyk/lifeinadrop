const canvas = document.getElementById('microscopeCanvas');
const ctx = canvas.getContext('2d');

let canvasSize = 600;
let centerX = canvasSize / 2;
let centerY = canvasSize / 2;
let radius = canvasSize / 2 - 10;

let zoomLevel = 4;
let focusValue = 50;
let baseWorldRadius = radius * 2;

let lastTime = 0;
const FPS = 60;
const frameTime = 1000 / FPS;

let cameraShakeX = 0;
let cameraShakeY = 0;
let targetShakeX = 0;
let targetShakeY = 0;
let shakeUpdateCounter = 0;

let breathingNoisePhase = Math.random() * Math.PI * 2;
const breathingSpeed = 0.0015;

let appMode = 'student';
let studentHintsEnabled = true;
let teacherHintsEnabled = true;
let studentActiveStimuliCount = 0;
let autoHintTimer = null;
let lastAutoHint = '';
let teacherActiveFactors = [];

const taxisChartsCanvas = document.getElementById('taxisChartsCanvas');
const taxisChartsCtx = taxisChartsCanvas ? taxisChartsCanvas.getContext('2d') : null;
const taxisChartsContainer = document.getElementById('taxisChartsContainer');

class TaxisAnalytics {
    constructor() {
        this.history = [];
        this.experimentHistory = [];
        this.maxHistoryLength = 200;
        this.updateInterval = 250;
        this.lastUpdateTime = 0;
        this.movingAverageWindow = 5;
        this.isExperimentActive = false;
        this.experimentStartTime = 0;
        this.experimentActiveFactors = [];
        this.chartsFrozen = false;
    }

    startExperiment(currentTime, activeFactors) {
        this.isExperimentActive = true;
        this.experimentStartTime = currentTime;
        this.experimentHistory = [];
        this.experimentActiveFactors = [...activeFactors];
        this.chartsFrozen = false;
    }

    stopExperiment() {
        this.isExperimentActive = false;
        this.chartsFrozen = true;
        return this.analyzeExperiment();
    }

    update(currentTime, infusoria) {
        if (currentTime - this.lastUpdateTime < this.updateInterval) {
            return;
        }
        this.lastUpdateTime = currentTime;

        let totalChemotaxis = 0;
        let totalPhototaxis = 0;
        let totalThermotaxis = 0;
        let reactingCount = 0;

        infusoria.forEach(inf => {
            if (inf.taxisVectors.chemotaxis && inf.taxisVectors.chemotaxis.strength > 0.0001) {
                totalChemotaxis += inf.taxisVectors.chemotaxis.strength;
            }
            if (inf.taxisVectors.phototaxis && inf.taxisVectors.phototaxis.strength > 0.0001) {
                totalPhototaxis += inf.taxisVectors.phototaxis.strength;
            }
            if (inf.taxisVectors.thermotaxis && inf.taxisVectors.thermotaxis.strength > 0.0001) {
                totalThermotaxis += inf.taxisVectors.thermotaxis.strength;
            }
        });

        const avgChemotaxis = infusoria.length > 0 ? totalChemotaxis / infusoria.length : 0;
        const avgPhototaxis = infusoria.length > 0 ? totalPhototaxis / infusoria.length : 0;
        const avgThermotaxis = infusoria.length > 0 ? totalThermotaxis / infusoria.length : 0;

        const scaleFactor = 2.0;
        const scaledChemotaxis = Math.min(1.0, avgChemotaxis * scaleFactor);
        const scaledPhototaxis = Math.min(1.0, avgPhototaxis * scaleFactor);
        const scaledThermotaxis = Math.min(1.0, avgThermotaxis * scaleFactor);

        const dataPoint = {
            time: currentTime,
            chemotaxis: scaledChemotaxis,
            phototaxis: scaledPhototaxis,
            thermotaxis: scaledThermotaxis
        };

        this.history.push(dataPoint);
        if (this.history.length > this.maxHistoryLength) {
            this.history.shift();
        }

        if (this.isExperimentActive && !this.chartsFrozen) {
            const relativeTime = currentTime - this.experimentStartTime;
            this.experimentHistory.push({
                relativeTime: relativeTime,
                chemotaxis: scaledChemotaxis,
                phototaxis: scaledPhototaxis,
                thermotaxis: scaledThermotaxis
            });
        }
    }

    getSmoothedData() {
        const sourceData = this.chartsFrozen && this.experimentHistory.length > 0 ? 
            this.experimentHistory.map(h => ({
                time: this.experimentStartTime + h.relativeTime,
                chemotaxis: h.chemotaxis,
                phototaxis: h.phototaxis,
                thermotaxis: h.thermotaxis
            })) : this.history;
        
        if (sourceData.length === 0) return [];
        
        const smoothed = [];
        for (let i = 0; i < sourceData.length; i++) {
            const windowStart = Math.max(0, i - Math.floor(this.movingAverageWindow / 2));
            const windowEnd = Math.min(sourceData.length, i + Math.ceil(this.movingAverageWindow / 2));
            let sumChemo = 0, sumPhoto = 0, sumThermo = 0;
            let count = 0;
            
            for (let j = windowStart; j < windowEnd; j++) {
                sumChemo += sourceData[j].chemotaxis;
                sumPhoto += sourceData[j].phototaxis;
                sumThermo += sourceData[j].thermotaxis;
                count++;
            }
            
            smoothed.push({
                time: sourceData[i].time,
                chemotaxis: sumChemo / count,
                phototaxis: sumPhoto / count,
                thermotaxis: sumThermo / count
            });
        }
        return smoothed;
    }

    analyzeExperiment() {
        if (this.experimentHistory.length < 10) {
            return {
                conclusion: 'Недостатньо даних для аналізу. Експеримент повинен тривати довше.',
                dominantTaxis: null,
                hasAdaptation: false,
                competition: false
            };
        }

        const data = this.experimentHistory;
        const timeRange = data[data.length - 1].relativeTime - data[0].relativeTime;
        if (timeRange < 5000) {
            return {
                conclusion: 'Експеримент занадто короткий. Для надійного аналізу потрібно більше часу.',
                dominantTaxis: null,
                hasAdaptation: false,
                competition: false
            };
        }

        let areaChemo = 0;
        let areaPhoto = 0;
        let areaThermo = 0;

        for (let i = 1; i < data.length; i++) {
            const dt = data[i].relativeTime - data[i - 1].relativeTime;
            areaChemo += (data[i].chemotaxis + data[i - 1].chemotaxis) / 2 * dt;
            areaPhoto += (data[i].phototaxis + data[i - 1].phototaxis) / 2 * dt;
            areaThermo += (data[i].thermotaxis + data[i - 1].thermotaxis) / 2 * dt;
        }

        const dominantTaxis = areaChemo > areaPhoto && areaChemo > areaThermo ? 'chemotaxis' :
                              areaPhoto > areaThermo ? 'phototaxis' : 'thermotaxis';

        const firstThird = Math.floor(data.length / 3);
        const lastThird = Math.floor(data.length * 2 / 3);
        
        let firstAvgChemo = 0, lastAvgChemo = 0;
        let firstAvgPhoto = 0, lastAvgPhoto = 0;
        
        for (let i = 0; i < firstThird; i++) {
            firstAvgChemo += data[i].chemotaxis;
            firstAvgPhoto += data[i].phototaxis;
        }
        firstAvgChemo /= firstThird;
        firstAvgPhoto /= firstThird;

        for (let i = lastThird; i < data.length; i++) {
            lastAvgChemo += data[i].chemotaxis;
            lastAvgPhoto += data[i].phototaxis;
        }
        lastAvgChemo /= (data.length - lastThird);
        lastAvgPhoto /= (data.length - lastThird);

        const adaptationThreshold = 0.15;
        const hasAdaptation = Math.abs(firstAvgChemo - lastAvgChemo) > adaptationThreshold ||
                             Math.abs(firstAvgPhoto - lastAvgPhoto) > adaptationThreshold;

        const competitionThreshold = 0.3;
        const competition = Math.min(areaChemo, areaPhoto) / Math.max(areaChemo, areaPhoto) > competitionThreshold &&
                           areaChemo > 0.1 && areaPhoto > 0.1;

        let conclusion = '';

        if (this.experimentActiveFactors.includes('food') && this.experimentActiveFactors.includes('light')) {
            if (competition) {
                conclusion += 'Спостерігалася конкуренція між хемотаксисом та фототаксисом. ';
                if (dominantTaxis === 'chemotaxis') {
                    conclusion += 'Хемотаксис (рух до їжі) домінував над фототаксисом (уникнення світла). ';
                } else if (dominantTaxis === 'phototaxis') {
                    conclusion += 'Фототаксис (уникнення світла) домінував над хемотаксисом (рух до їжі). ';
                } else {
                    conclusion += 'Обидва таксиси мали подібну активність протягом експерименту. ';
                }
            } else {
                if (dominantTaxis === 'chemotaxis') {
                    conclusion += 'Домінував хемотаксис: інфузорії переважно рухалися до джерела їжі, незважаючи на наявність світла. ';
                } else {
                    conclusion += 'Домінував фототаксис: інфузорії переважно уникали світла, навіть при наявності їжі. ';
                }
            }
        } else if (this.experimentActiveFactors.includes('food')) {
            conclusion += 'Домінував позитивний хемотаксис: інфузорії активно рухалися до джерела їжі. ';
        } else if (this.experimentActiveFactors.includes('acid')) {
            conclusion += 'Домінував негативний хемотаксис: інфузорії уникали кислого середовища. ';
        } else if (this.experimentActiveFactors.includes('light')) {
            conclusion += 'Домінував негативний фототаксис: інфузорії уникали світла. ';
        } else if (this.experimentActiveFactors.includes('heat')) {
            conclusion += 'Домінував термотаксис: інфузорії реагували на температуру. ';
        }

        if (hasAdaptation) {
            conclusion += 'Спостерігалася адаптація: активність таксисів змінювалася з часом, що вказує на звикання до стимулу. ';
        } else if (dominantTaxis !== null && data.length > 20) {
            conclusion += 'Активність таксисів була стабільною протягом експерименту, адаптація не спостерігалася. ';
        }

        if (conclusion === '') {
            conclusion = 'Активність таксисів була низькою або відсутньою. Перевірте, чи активні фактори середовища.';
        }

        return {
            conclusion: conclusion.trim(),
            dominantTaxis: dominantTaxis,
            hasAdaptation: hasAdaptation,
            competition: competition,
            areas: {
                chemotaxis: areaChemo,
                phototaxis: areaPhoto,
                thermotaxis: areaThermo
            }
        };
    }
}

const taxisAnalytics = new TaxisAnalytics();

function resizeCanvas() {
    const view = document.querySelector('.microscope-view');
    if (!view) return;
    const size = Math.min(view.clientWidth, view.clientHeight);
    canvasSize = size;
    canvas.width = canvasSize;
    canvas.height = canvasSize;
    centerX = canvasSize / 2;
    centerY = canvasSize / 2;
    radius = canvasSize / 2 - 10;
    baseWorldRadius = radius * 2;
}

window.addEventListener('resize', () => {
    resizeCanvas();
    resizeTaxisChartsCanvas();
});
resizeCanvas();
resizeTaxisChartsCanvas();

class Infusoria {
    constructor(x, y) {
        this.worldX = x;
        this.worldY = y;
        this.baseSize = 3 + Math.random() * 2;
        this.color = `hsl(${180 + Math.random() * 60}, 70%, ${50 + Math.random() * 30}%)`;
        
        const initialAngle = Math.random() * Math.PI * 2;
        this.baseSpeed = 0.5 + Math.random() * 0.4;
        this.speed = this.baseSpeed;
        
        this.vx = Math.cos(initialAngle) * this.speed;
        this.vy = Math.sin(initialAngle) * this.speed;
        this.angle = initialAngle;
        
        this.turnBias = (Math.random() - 0.5) * 0.04;
        this.baseCurvature = this.turnBias * 0.6 + (Math.random() - 0.5) * 0.015;
        this.curvature = this.baseCurvature;
        this.targetCurvature = this.baseCurvature;
        
        this.noiseSensitivity = 0.5 + Math.random() * 0.8;
        this.taxisSensitivity = 0.7 + Math.random() * 0.6;
        this.loopTendency = 0.3 + Math.random() * 0.4;
        
        this.sensitivity = 0.8 + Math.random() * 0.4;
        this.adaptationRate = 0.985 + Math.random() * 0.01;
        this.stimulusMemory = {};
        this.stimulusAdaptation = {};
        this.dominantTaxisMemory = { type: null, strength: 0 };
        this.adaptationUpdateCounter = 0;
        
        this.noisePhase = Math.random() * Math.PI * 2;
        this.noiseAmplitude = 0.015 + Math.random() * 0.025;
        this.noiseSpeed = 0.02 + Math.random() * 0.03;
        
        this.curvatureSmoothing = 0.12;
        this.curvatureChangeRate = 0.08;
        
        this.lastReactionFrame = 0;
        this.stuckCheckCounter = 0;
        this.disorientationPhase = Math.random() * Math.PI * 2;
        
        this.taxisVectors = { chemotaxis: null, phototaxis: null, thermotaxis: null };
    }

    getWorldRadius() {
        return baseWorldRadius;
    }

    getSize() {
        return this.baseSize * (zoomLevel / 4);
    }

    getScreenX() {
        const dx = this.worldX - centerX;
        return centerX + dx * (zoomLevel / 4);
    }

    getScreenY() {
        const dy = this.worldY - centerY;
        return centerY + dy * (zoomLevel / 4);
    }

    worldToScreen(worldX, worldY) {
        const dx = worldX - centerX;
        const dy = worldY - centerY;
        return {
            x: centerX + dx * (zoomLevel / 4),
            y: centerY + dy * (zoomLevel / 4)
        };
    }

    applyBoundaryCurvature() {
        const dx = this.worldX - centerX;
        const dy = this.worldY - centerY;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const maxDist = this.getWorldRadius() / 2;
        const influenceDist = maxDist * 0.88;
        
        if (dist > influenceDist) {
            const t = Math.min(1, (dist - influenceDist) / (maxDist - influenceDist));
            const smoothT = t * t * (3 - 2 * t);
            const boundaryAngle = Math.atan2(dy, dx);
            const currentDirection = this.angle;
            let angleToBoundary = boundaryAngle - currentDirection;
            
            while (angleToBoundary > Math.PI) angleToBoundary -= Math.PI * 2;
            while (angleToBoundary < -Math.PI) angleToBoundary += Math.PI * 2;
            
            const inwardCurvature = smoothT * Math.sign(angleToBoundary) * 0.25;
            this.targetCurvature += inwardCurvature * 0.15;
        }
    }

    applyAntiCluster(infusoria) {
        const clusterRadius = 40;
        const clusterStrength = 0.08;
        
        for (const other of infusoria) {
            if (other === this) continue;
            
            const dx = other.worldX - this.worldX;
            const dy = other.worldY - this.worldY;
            const dist = Math.sqrt(dx * dx + dy * dy);
            
            if (dist < clusterRadius && dist > 0.1) {
                const t = dist / clusterRadius;
                const pushFactor = (1 - t) * (1 - t);
                const otherAngle = Math.atan2(dy, dx);
                let angleDiff = otherAngle - this.angle;
                
                while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
                while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
                
                const avoidanceCurvature = -Math.sign(angleDiff) * pushFactor * clusterStrength * 0.5;
                this.targetCurvature += avoidanceCurvature;
            }
        }
    }

    update() {
        this.applyBoundaryCurvature();
        this.applyAntiCluster(infusoria);
        
        this.curvature += (this.targetCurvature - this.curvature) * this.curvatureSmoothing;
        this.curvature = Math.max(-0.12, Math.min(0.12, this.curvature));
        
        const lowFreqNoise = Math.sin(this.noisePhase) * this.noiseAmplitude * this.noiseSensitivity;
        this.noisePhase += this.noiseSpeed;
        if (this.noisePhase > Math.PI * 2) this.noisePhase -= Math.PI * 2;
        
        this.angle += this.curvature + lowFreqNoise;
        this.angle = ((this.angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        
        this.vx = Math.cos(this.angle) * this.speed;
        this.vy = Math.sin(this.angle) * this.speed;
        
        this.worldX += this.vx;
        this.worldY += this.vy;
        
        this.lastReactionFrame++;
        if (this.lastReactionFrame > 300) {
            this.lastReactionFrame = 0;
        }
    }

    updateAdaptation(stimuli) {
        this.adaptationUpdateCounter++;
        const updateInterval = 45;
        
        if (this.adaptationUpdateCounter < updateInterval) {
            return;
        }
        this.adaptationUpdateCounter = 0;
        
        const activeStimuli = stimuli.filter(s => s.isActive());
        const stimulusTypes = new Set(activeStimuli.map(s => s.type));
        
        for (const type of ['food', 'acid', 'light', 'heat']) {
            const stimKey = `${type}_adaptation`;
            if (stimulusTypes.has(type)) {
                if (!this.stimulusAdaptation[stimKey]) {
                    this.stimulusAdaptation[stimKey] = 1.0;
                }
                this.stimulusAdaptation[stimKey] = Math.max(0.6, this.stimulusAdaptation[stimKey] * (0.995 + Math.random() * 0.003));
            } else {
                if (this.stimulusAdaptation[stimKey]) {
                    const recoveryRate = 0.008;
                    this.stimulusAdaptation[stimKey] = Math.min(1.0, this.stimulusAdaptation[stimKey] + recoveryRate);
                    if (this.stimulusAdaptation[stimKey] > 0.99) {
                        delete this.stimulusAdaptation[stimKey];
                    }
                }
            }
        }
    }

    calculateMovementForces(stimuli) {
        this.updateAdaptation(stimuli);
        
        this.targetCurvature = this.baseCurvature;
        
        if (stimuli.length === 0) {
            this.taxisVectors = { chemotaxis: null, phototaxis: null, thermotaxis: null };
            return;
        }

        let curvatureAdjustment = 0;
        let saltEffect = 1;
        let nearStimulus = false;
        const disorientationRadius = 50;
        
        let chemotaxisDirection = 0;
        let chemotaxisStrength = 0;
        let phototaxisDirection = 0;
        let phototaxisStrength = 0;
        let thermotaxisDirection = 0;
        let thermotaxisStrength = 0;

        for (const stim of stimuli) {
            if (!stim.isActive()) continue;

            const dx = stim.worldX - this.worldX;
            const dy = stim.worldY - this.worldY;
            const distSq = dx * dx + dy * dy;
            const dist = Math.sqrt(distSq);

            if (dist < stim.baseRadius && dist > 0) {
                const saturationRadius = stim.baseRadius * 0.25;
                let distanceFactor;
                
                if (dist < saturationRadius) {
                    const t = dist / saturationRadius;
                    distanceFactor = t * t * (3 - 2 * t);
                } else {
                    const t = (dist - saturationRadius) / (stim.baseRadius - saturationRadius);
                    distanceFactor = 1 - t * t * (3 - 2 * t);
                }
                
                let influence = distanceFactor * stim.strength;
                
                const adaptKey = `${stim.type}_adaptation`;
                const adaptation = this.stimulusAdaptation[adaptKey] || 1.0;
                influence *= adaptation;
                influence *= this.taxisSensitivity;
                
                if (appMode === 'student') {
                    influence = influence * 1.3;
                } else {
                    influence *= this.sensitivity;
                }
                
                const stimAngle = Math.atan2(dy, dx);
                let angleToStim = stimAngle - this.angle;
                while (angleToStim > Math.PI) angleToStim -= Math.PI * 2;
                while (angleToStim < -Math.PI) angleToStim += Math.PI * 2;
                
                if (dist < disorientationRadius) {
                    nearStimulus = true;
                    this.disorientationPhase += 0.15;
                    const disorientationStrength = (1 - dist / disorientationRadius) * influence * 0.4;
                    const randomCurvature = (Math.random() - 0.5) * disorientationStrength * this.loopTendency;
                    curvatureAdjustment += randomCurvature;
                    
                    const microLoop = Math.sin(this.disorientationPhase) * disorientationStrength * 0.25 * this.loopTendency;
                    curvatureAdjustment += microLoop;
                }
                
                if (stim.type === 'food' || stim.type === 'acid') {
                    const dir = stim.attraction > 0 ? 1 : -1;
                    const baseTurnStrength = influence * Math.abs(stim.attraction) * 0.35;
                    const probabilisticFactor = 0.7 + Math.random() * 0.6;
                    const turnStrength = baseTurnStrength * probabilisticFactor;
                    const adjustment = Math.sign(angleToStim) * turnStrength * dir * this.taxisSensitivity;
                    curvatureAdjustment += adjustment;
                    chemotaxisDirection += adjustment;
                    chemotaxisStrength += Math.abs(baseTurnStrength);
                } else if (stim.type === 'light') {
                    const baseTurnStrength = influence * Math.abs(stim.attraction) * 0.28;
                    const probabilisticFactor = 0.7 + Math.random() * 0.6;
                    const turnStrength = baseTurnStrength * probabilisticFactor;
                    const adjustment = -Math.sign(angleToStim) * turnStrength * this.taxisSensitivity;
                    curvatureAdjustment += adjustment;
                    phototaxisDirection += adjustment;
                    phototaxisStrength += Math.abs(baseTurnStrength);
                } else if (stim.type === 'heat') {
                    const baseTurnStrength = influence * Math.abs(stim.attraction) * 0.22;
                    const probabilisticFactor = 0.7 + Math.random() * 0.6;
                    const turnStrength = baseTurnStrength * probabilisticFactor;
                    const adjustment = -Math.sign(angleToStim) * turnStrength * this.taxisSensitivity;
                    curvatureAdjustment += adjustment;
                    thermotaxisDirection += adjustment;
                    thermotaxisStrength += Math.abs(baseTurnStrength);
                } else if (stim.type === 'salt') {
                    const saltIntensity = appMode === 'teacher' ? 
                        Math.max(0.25, 1 - influence * (0.75 + Math.random() * 0.15)) : 
                        Math.max(0.35, 1 - influence * 0.65);
                    saltEffect = Math.min(saltEffect, saltIntensity);
                }
            }
        }

        this.speed = this.baseSpeed * saltEffect;
        this.targetCurvature += curvatureAdjustment;
        
        if (!nearStimulus) {
            this.disorientationPhase = Math.random() * Math.PI * 2;
        }
        
        this.taxisVectors.chemotaxis = chemotaxisStrength > 0.0001 ? {
            curvature: chemotaxisDirection,
            strength: chemotaxisStrength
        } : null;

        this.taxisVectors.phototaxis = phototaxisStrength > 0.0001 ? {
            curvature: phototaxisDirection,
            strength: phototaxisStrength
        } : null;

        this.taxisVectors.thermotaxis = thermotaxisStrength > 0.0001 ? {
            curvature: thermotaxisDirection,
            strength: thermotaxisStrength
        } : null;
        
        this.lastReactionFrame = 0;
    }
    
    reactToStimulus(stimuli) {
        this.calculateMovementForces(stimuli);
    }

    sanityCheck(stimuli) {
        const activeStimuli = stimuli.filter(s => s.isActive());
        if (activeStimuli.length > 0) {
            this.stuckCheckCounter = 0;
            return false;
        }
        
        this.stuckCheckCounter++;
        
        if (this.stuckCheckCounter > 180) {
            const speed = Math.sqrt(this.vx * this.vx + this.vy * this.vy);
            if (speed < 0.005) {
                this.targetCurvature += (Math.random() - 0.5) * 0.06;
                this.stuckCheckCounter = 0;
                return true;
            }
            this.stuckCheckCounter = 0;
        }
        return false;
    }

    draw() {
        const screen = this.worldToScreen(this.worldX, this.worldY);
        const screenSize = this.getSize();
        
        if (screen.x < -screenSize * 3 || screen.x > canvasSize + screenSize * 3 ||
            screen.y < -screenSize * 3 || screen.y > canvasSize + screenSize * 3) {
            return;
        }
        
        const dx = this.worldX - centerX;
        const dy = this.worldY - centerY;
        const distFromCenter = Math.sqrt(dx * dx + dy * dy);
        const maxDist = this.getWorldRadius() / 2;
        const normalizedDist = Math.min(1, distFromCenter / (maxDist * 0.7));
        
        const dofFactor = Math.pow(normalizedDist, 1.8);
        const dofIntensity = Math.max(0, (zoomLevel / 4 - 1) * 0.12);
        const dofAlpha = 1 - dofFactor * dofIntensity;
        const dofAlphaClamped = Math.max(0.75, Math.min(1, dofAlpha));
        
        ctx.save();
        ctx.translate(screen.x, screen.y);
        ctx.rotate(this.angle);
        
        ctx.globalAlpha = dofAlphaClamped;
        
        ctx.fillStyle = this.color;
        ctx.beginPath();
        ctx.ellipse(0, 0, screenSize * 2, screenSize, 0, 0, Math.PI * 2);
        ctx.fill();
        
        ctx.fillStyle = `rgba(255, 255, 255, ${0.8 * dofAlphaClamped})`;
        ctx.beginPath();
        ctx.arc(screenSize * 1.2, 0, screenSize * 0.4, 0, Math.PI * 2);
        ctx.fill();
        
        ctx.restore();
        
        if (appMode === 'teacher' && (this.taxisVectors.chemotaxis || this.taxisVectors.phototaxis || this.taxisVectors.thermotaxis)) {
            ctx.save();
            ctx.globalAlpha = 0.6;
            const arcRadius = screenSize * 3.5;
            
            if (this.taxisVectors.chemotaxis && this.taxisVectors.chemotaxis.strength > 0.01) {
                const taxisCurvature = this.taxisVectors.chemotaxis.curvature;
                if (Math.abs(taxisCurvature) > 0.003) {
                    const turnDirection = Math.sign(taxisCurvature);
                    const arcLength = Math.min(Math.abs(taxisCurvature) * 20, Math.PI * 0.35);
                    const perpAngle = this.angle + Math.PI / 2;
                    const centerX = screen.x - Math.cos(perpAngle) * arcRadius * turnDirection;
                    const centerY = screen.y - Math.sin(perpAngle) * arcRadius * turnDirection;
                    
                    ctx.strokeStyle = 'rgba(100, 255, 100, 0.7)';
                    ctx.lineWidth = 1.3;
                    ctx.setLineDash([4, 3]);
                    ctx.beginPath();
                    ctx.arc(centerX, centerY, arcRadius, this.angle - arcLength * 0.5, this.angle + arcLength * 0.5, turnDirection < 0);
                    ctx.stroke();
                }
            }
            
            if (this.taxisVectors.phototaxis && this.taxisVectors.phototaxis.strength > 0.01) {
                const taxisCurvature = this.taxisVectors.phototaxis.curvature;
                if (Math.abs(taxisCurvature) > 0.003) {
                    const turnDirection = Math.sign(taxisCurvature);
                    const arcLength = Math.min(Math.abs(taxisCurvature) * 18, Math.PI * 0.3);
                    const perpAngle = this.angle + Math.PI / 2;
                    const centerX = screen.x - Math.cos(perpAngle) * arcRadius * turnDirection;
                    const centerY = screen.y - Math.sin(perpAngle) * arcRadius * turnDirection;
                    
                    ctx.strokeStyle = 'rgba(255, 255, 100, 0.7)';
                    ctx.lineWidth = 1.3;
                    ctx.setLineDash([4, 3]);
                    ctx.beginPath();
                    ctx.arc(centerX, centerY, arcRadius, this.angle - arcLength * 0.5, this.angle + arcLength * 0.5, turnDirection < 0);
                    ctx.stroke();
                }
            }
            
            if (this.taxisVectors.thermotaxis && this.taxisVectors.thermotaxis.strength > 0.01) {
                const taxisCurvature = this.taxisVectors.thermotaxis.curvature;
                if (Math.abs(taxisCurvature) > 0.003) {
                    const turnDirection = Math.sign(taxisCurvature);
                    const arcLength = Math.min(Math.abs(taxisCurvature) * 16, Math.PI * 0.25);
                    const perpAngle = this.angle + Math.PI / 2;
                    const centerX = screen.x - Math.cos(perpAngle) * arcRadius * turnDirection;
                    const centerY = screen.y - Math.sin(perpAngle) * arcRadius * turnDirection;
                    
                    ctx.strokeStyle = 'rgba(255, 165, 0, 0.7)';
                    ctx.lineWidth = 1.3;
                    ctx.setLineDash([4, 3]);
                    ctx.beginPath();
                    ctx.arc(centerX, centerY, arcRadius, this.angle - arcLength * 0.4, this.angle + arcLength * 0.4, turnDirection < 0);
                    ctx.stroke();
                }
            }
            
            ctx.setLineDash([]);
            ctx.restore();
        }
    }
}

class Stimulus {
    constructor(worldX, worldY, type, radius = 100, strength = 1, attraction = 1) {
        this.worldX = worldX;
        this.worldY = worldY;
        this.type = type;
        this.baseRadius = radius;
        this.strength = strength;
        this.attraction = attraction;
        this.age = 0;
        this.maxAge = 300;
        this.decay = strength / this.maxAge;
    }

    getRadius() {
        return this.baseRadius * (zoomLevel / 4);
    }

    getScreenX() {
        const dx = this.worldX - centerX;
        return centerX + dx * (zoomLevel / 4);
    }

    getScreenY() {
        const dy = this.worldY - centerY;
        return centerY + dy * (zoomLevel / 4);
    }

    update() {
        this.age++;
        this.strength = Math.max(0, this.strength - this.decay);
        
        if (this.type === 'heat' && this.strength > 0) {
            this.worldX += (Math.random() - 0.5) * 1.5;
            this.worldY += (Math.random() - 0.5) * 1.5;
            
            const dx = this.worldX - centerX;
            const dy = this.worldY - centerY;
            const dist = Math.sqrt(dx * dx + dy * dy);
            const maxDist = baseWorldRadius / 2 - 10;
            if (dist > maxDist) {
                this.worldX = centerX + (dx / dist) * maxDist;
                this.worldY = centerY + (dy / dist) * maxDist;
            }
        }
    }

    draw() {
        if (this.strength <= 0) return;

        const screenX = this.getScreenX();
        const screenY = this.getScreenY();
        const screenRadius = this.getRadius();

        if (screenX < -screenRadius || screenX > canvasSize + screenRadius ||
            screenY < -screenRadius || screenY > canvasSize + screenRadius) {
            return;
        }

        const dx = this.worldX - centerX;
        const dy = this.worldY - centerY;
        const distFromCenter = Math.sqrt(dx * dx + dy * dy);
        const maxDist = baseWorldRadius / 2;
        const normalizedDist = Math.min(1, distFromCenter / (maxDist * 0.7));
        
        const dofFactor = Math.pow(normalizedDist, 1.8);
        const dofIntensity = Math.max(0, (zoomLevel / 4 - 1) * 0.1);
        const dofAlpha = 1 - dofFactor * dofIntensity;
        const dofAlphaClamped = Math.max(0.8, Math.min(1, dofAlpha));

        const alpha = this.strength * 0.25 * dofAlphaClamped;
        
        let color;
        switch (this.type) {
            case 'food':
                color = `rgba(100, 255, 100, ${alpha})`;
                break;
            case 'acid':
                color = `rgba(255, 100, 100, ${alpha})`;
                break;
            case 'heat':
                color = `rgba(255, 200, 0, ${alpha})`;
                break;
            case 'light':
                color = `rgba(255, 255, 200, ${alpha})`;
                break;
            case 'salt':
                color = `rgba(200, 200, 255, ${alpha})`;
                break;
            default:
                color = `rgba(255, 255, 255, ${alpha})`;
        }

        const gradient = ctx.createRadialGradient(
            screenX, screenY, 0,
            screenX, screenY, screenRadius
        );
        gradient.addColorStop(0, color);
        gradient.addColorStop(0.7, color.replace(/[\d.]+\)$/, '0)'));
        gradient.addColorStop(1, 'transparent');

        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(screenX, screenY, screenRadius, 0, Math.PI * 2);
        ctx.fill();
    }

    isActive() {
        return this.strength > 0 && this.age < this.maxAge;
    }
}

const infusoria = [];
let stimuli = [];

function initInfusoria() {
    const count = 35 + Math.floor(Math.random() * 16);
    infusoria.length = 0;
    const worldRadius = baseWorldRadius / 2;
    const safeRadius = worldRadius * 0.75;
    
    for (let i = 0; i < count; i++) {
        let x, y;
        let attempts = 0;
        let validPosition = false;
        
        while (!validPosition && attempts < 100) {
            const angle = Math.random() * Math.PI * 2;
            const r = Math.sqrt(Math.random()) * safeRadius;
            x = centerX + Math.cos(angle) * r;
            y = centerY + Math.sin(angle) * r;
            
            const distFromCenter = Math.sqrt((x - centerX) ** 2 + (y - centerY) ** 2);
            if (distFromCenter < safeRadius) {
                let tooClose = false;
                for (const other of infusoria) {
                    const dx = x - other.worldX;
                    const dy = y - other.worldY;
                    const dist = Math.sqrt(dx * dx + dy * dy);
                    if (dist < 25) {
                        tooClose = true;
                        break;
                    }
                }
                if (!tooClose) {
                    validPosition = true;
                }
            }
            attempts++;
        }
        
        if (validPosition) {
            infusoria.push(new Infusoria(x, y));
        } else {
            const angle = Math.random() * Math.PI * 2;
            const r = Math.random() * safeRadius * 0.5;
            x = centerX + Math.cos(angle) * r;
            y = centerY + Math.sin(angle) * r;
            infusoria.push(new Infusoria(x, y));
        }
    }
}

function screenToWorld(screenX, screenY) {
    const dx = (screenX - centerX) / (zoomLevel / 4);
    const dy = (screenY - centerY) / (zoomLevel / 4);
    return {
        x: centerX + dx,
        y: centerY + dy
    };
}

function addStimulus(event, type) {
    if (appMode === 'student') {
        const activeStimuli = stimuli.filter(s => s.isActive());
        if (activeStimuli.length >= 2) {
            showStudentWarning('Занадто багато факторів! Спочатку почекайте, поки діють поточні фактори.');
            return;
        }
    }
    
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvasSize / rect.width;
    const scaleY = canvasSize / rect.height;
    const screenX = (event.clientX - rect.left) * scaleX;
    const screenY = (event.clientY - rect.top) * scaleY;
    
    const distToCenter = Math.sqrt((screenX - centerX) ** 2 + (screenY - centerY) ** 2);
    if (distToCenter > radius) return;

    const world = screenToWorld(screenX, screenY);

    let radius_val, strength, attraction;
    
    if (appMode === 'student') {
        switch (type) {
            case 'food':
                radius_val = 140;
                strength = 1.4;
                attraction = 1.2;
                break;
            case 'acid':
                radius_val = 120;
                strength = 1.7;
                attraction = -1.7;
                break;
            case 'light':
                radius_val = 160;
                strength = 1.0;
                attraction = -0.8;
                break;
            default:
                radius_val = 120;
                strength = 1.3;
                attraction = 1.0;
        }
    } else {
        const variance = 0.15;
        switch (type) {
            case 'food':
                radius_val = 100 + (Math.random() - 0.5) * 30;
                strength = 1.0 + (Math.random() - 0.5) * variance * 2;
                attraction = 0.9 + (Math.random() - 0.5) * variance;
                break;
            case 'acid':
                radius_val = 90 + (Math.random() - 0.5) * 20;
                strength = 1.3 + (Math.random() - 0.5) * variance * 2;
                attraction = -1.4 - (Math.random() - 0.5) * variance;
                break;
            case 'heat':
                radius_val = 70 + (Math.random() - 0.5) * 20;
                strength = 0.9 + (Math.random() - 0.5) * variance;
                attraction = -0.7 - (Math.random() - 0.5) * variance;
                break;
            case 'light':
                radius_val = 130 + (Math.random() - 0.5) * 40;
                strength = 0.7 + (Math.random() - 0.5) * variance;
                attraction = -0.5 - (Math.random() - 0.5) * variance;
                break;
            case 'salt':
                radius_val = 100 + (Math.random() - 0.5) * 20;
                strength = 0.9 + (Math.random() - 0.5) * variance;
                attraction = 0;
                break;
            default:
                radius_val = 100;
                strength = 1.0;
                attraction = 0;
        }
    }
    
    stimuli.push(new Stimulus(world.x, world.y, type, radius_val, strength, attraction));
    
    if (appMode === 'student') {
        studentActiveStimuliCount = stimuli.filter(s => s.isActive()).length;
        scheduleAutoHint();
    }
}

function updateCameraShake() {
    shakeUpdateCounter++;
    
    if (zoomLevel >= 40) {
        if (shakeUpdateCounter % 3 === 0) {
            targetShakeX = (Math.random() - 0.5) * 0.8;
            targetShakeY = (Math.random() - 0.5) * 0.8;
        }
        cameraShakeX += (targetShakeX - cameraShakeX) * 0.3;
        cameraShakeY += (targetShakeY - cameraShakeY) * 0.3;
    } else if (zoomLevel >= 10) {
        if (shakeUpdateCounter % 5 === 0) {
            targetShakeX = (Math.random() - 0.5) * 0.4;
            targetShakeY = (Math.random() - 0.5) * 0.4;
        }
        cameraShakeX += (targetShakeX - cameraShakeX) * 0.25;
        cameraShakeY += (targetShakeY - cameraShakeY) * 0.25;
    } else {
        targetShakeX = 0;
        targetShakeY = 0;
        cameraShakeX *= 0.8;
        cameraShakeY *= 0.8;
        if (Math.abs(cameraShakeX) < 0.01) cameraShakeX = 0;
        if (Math.abs(cameraShakeY) < 0.01) cameraShakeY = 0;
    }
}

function updateBreathingNoise(deltaTime) {
    breathingNoisePhase += breathingSpeed * (deltaTime / 16.67);
    if (breathingNoisePhase > Math.PI * 2) breathingNoisePhase -= Math.PI * 2;
}

function updateFocusBlur() {
    const optimalFocus = 50;
    const focusDeviation = Math.abs(focusValue - optimalFocus);
    let blurAmount = (focusDeviation / 50) * 8;
    let contrastAmount = 100 - (focusDeviation / 50) * 40;
    let brightnessAmount = 100;
    
    const breathingIntensity = Math.sin(breathingNoisePhase) * 1.2;
    brightnessAmount += breathingIntensity;
    contrastAmount += breathingIntensity * 0.4;
    
    const dofBlur = Math.max(0, (zoomLevel / 4 - 1) * 0.25);
    blurAmount += dofBlur;
    
    canvas.style.filter = `blur(${blurAmount}px) contrast(${contrastAmount}%) brightness(${brightnessAmount}%)`;
}

function drawMicroscopeView() {
    ctx.save();
    
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvasSize, canvasSize);
    
    ctx.beginPath();
    ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
    ctx.clip();
    
    ctx.fillStyle = '#001122';
    ctx.fillRect(0, 0, canvasSize, canvasSize);
    
    ctx.restore();
}

function drawVignette() {
    const gradient = ctx.createRadialGradient(
        centerX, centerY, radius * 0.7,
        centerX, centerY, radius
    );
    gradient.addColorStop(0, 'transparent');
    gradient.addColorStop(1, 'rgba(0, 0, 0, 0.8)');
    
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
    ctx.fill();
}

function drawBorder() {
    ctx.strokeStyle = '#333';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
    ctx.stroke();
}

function resizeTaxisChartsCanvas() {
    if (!taxisChartsCanvas || !taxisChartsContainer) return;
    
    const container = taxisChartsContainer;
    const width = container.clientWidth || 600;
    const height = 150;
    
    taxisChartsCanvas.width = width;
    taxisChartsCanvas.height = height;
}

function drawTaxisCharts() {
    if (!taxisChartsCtx || !taxisChartsCanvas || appMode !== 'teacher') return;
    
    const width = taxisChartsCanvas.width;
    const height = taxisChartsCanvas.height;
    
    const legendWidth = 80;
    const minChartWidth = 130;
    const leftPadding = 45;
    const minRightPadding = 8;
    const legendSpacing = 4;
    
    const availableWidth = width - leftPadding - minRightPadding;
    const requiredWidth = minChartWidth + legendWidth + legendSpacing;
    
    let rightPadding;
    if (availableWidth >= requiredWidth) {
        rightPadding = legendWidth + legendSpacing + minRightPadding;
    } else {
        rightPadding = Math.max(minRightPadding + 5, Math.min(width * 0.3, availableWidth - minChartWidth));
    }
    
    const padding = { top: 25, right: Math.floor(rightPadding), bottom: 35, left: leftPadding };
    const chartWidth = width - padding.left - padding.right;
    const chartHeight = height - padding.top - padding.bottom;
    
    taxisChartsCtx.clearRect(0, 0, width, height);
    
    const smoothedData = taxisAnalytics.getSmoothedData();
    
    const legendX = Math.max(padding.left + chartWidth + 3, Math.min(width - legendWidth - minRightPadding, width - 85));
    const legendY = padding.top + 2;
    const legendItemHeight = 18;
    const chemotaxisColor = '#16a34a';
    const phototaxisColor = '#d97706';
    const thermotaxisColor = '#ea580c';
    
    if (smoothedData.length === 0) {
        if (legendX < width - minRightPadding && chartWidth > 50) {
            function drawLegendItem(y, color, label) {
                const markerSize = 10;
                const markerY = y + 8;
                const textX = legendX + markerSize + 4;
                const maxTextWidth = width - textX - minRightPadding;
                
                if (textX >= width - minRightPadding || maxTextWidth < 20) return;
                
                taxisChartsCtx.fillStyle = color;
                taxisChartsCtx.fillRect(legendX, markerY - markerSize / 2, markerSize, markerSize);
                taxisChartsCtx.strokeStyle = '#ffffff';
                taxisChartsCtx.lineWidth = 1.5;
                taxisChartsCtx.strokeRect(legendX, markerY - markerSize / 2, markerSize, markerSize);
                
                taxisChartsCtx.fillStyle = '#8a9ba8';
                let fontSize = 10;
                taxisChartsCtx.font = `600 ${fontSize}px system-ui, sans-serif`;
                taxisChartsCtx.textAlign = 'left';
                
                let metrics = taxisChartsCtx.measureText(label);
                while (metrics.width > maxTextWidth && fontSize > 8.5) {
                    fontSize -= 0.5;
                    taxisChartsCtx.font = `600 ${fontSize}px system-ui, sans-serif`;
                    metrics = taxisChartsCtx.measureText(label);
                }
                
                if (textX + metrics.width <= width - minRightPadding) {
                    taxisChartsCtx.fillText(label, textX, markerY + 2);
                }
            }
            
            drawLegendItem(legendY, chemotaxisColor, 'Хемотаксис');
            drawLegendItem(legendY + legendItemHeight, phototaxisColor, 'Фототаксис');
            drawLegendItem(legendY + legendItemHeight * 2, thermotaxisColor, 'Термотаксис');
        }
        return;
    }
    
    const minTime = smoothedData[0].time;
    const maxTime = smoothedData[smoothedData.length - 1].time;
    const timeRange = Math.max(maxTime - minTime, 1000);
    
    if (chartWidth > 50) {
        taxisChartsCtx.strokeStyle = '#d0d7de';
        taxisChartsCtx.lineWidth = 1.5;
        taxisChartsCtx.beginPath();
        taxisChartsCtx.moveTo(padding.left, padding.top);
        taxisChartsCtx.lineTo(padding.left, height - padding.bottom);
        taxisChartsCtx.lineTo(width - padding.right, height - padding.bottom);
        taxisChartsCtx.stroke();
        
        taxisChartsCtx.fillStyle = '#5a6c7d';
        taxisChartsCtx.font = '600 11px system-ui, sans-serif';
        taxisChartsCtx.textAlign = 'center';
        const axisLabelX = Math.max(padding.left, Math.min(width / 2, width - padding.right - legendWidth));
        taxisChartsCtx.fillText('Час', axisLabelX, height - 8);
        
        taxisChartsCtx.fillStyle = '#8a9ba8';
        taxisChartsCtx.font = '500 10px system-ui, sans-serif';
        taxisChartsCtx.textAlign = 'right';
        taxisChartsCtx.fillText('1.0', padding.left - 8, padding.top + 4);
        taxisChartsCtx.fillText('0.5', padding.left - 8, padding.top + chartHeight / 2 + 4);
        taxisChartsCtx.fillText('0.0', padding.left - 8, height - padding.bottom + 4);
    }
    
    function drawLegendItem(y, color, label, isActive) {
        if (legendX >= width - minRightPadding) return;
        
        const markerSize = 10;
        const markerY = y + 8;
        const textX = legendX + markerSize + 4;
        const maxTextWidth = width - textX - minRightPadding;
        const legendBoxWidth = Math.min(legendWidth - 4, width - legendX - minRightPadding);
        
        if (legendBoxWidth < 25 || textX >= width - minRightPadding || maxTextWidth < 20) return;
        
        if (isActive && legendBoxWidth > 20) {
            taxisChartsCtx.fillStyle = color + '15';
            taxisChartsCtx.fillRect(legendX - 2, y - 1, legendBoxWidth, legendItemHeight);
            taxisChartsCtx.strokeStyle = color;
            taxisChartsCtx.lineWidth = 1.5;
            taxisChartsCtx.strokeRect(legendX - 2, y - 1, legendBoxWidth, legendItemHeight);
        }
        
        taxisChartsCtx.fillStyle = color;
        taxisChartsCtx.fillRect(legendX, markerY - markerSize / 2, markerSize, markerSize);
        
        taxisChartsCtx.strokeStyle = '#ffffff';
        taxisChartsCtx.lineWidth = 1.5;
        taxisChartsCtx.strokeRect(legendX, markerY - markerSize / 2, markerSize, markerSize);
        
        if (isActive && textX + 6 < width - minRightPadding) {
            taxisChartsCtx.fillStyle = color;
            taxisChartsCtx.font = 'bold 8px system-ui, sans-serif';
            taxisChartsCtx.textAlign = 'left';
            taxisChartsCtx.fillText('●', textX - 1, markerY + 2);
        }
        
        taxisChartsCtx.fillStyle = isActive ? '#2c3e50' : '#8a9ba8';
        let fontSize = isActive ? 10 : 9;
        taxisChartsCtx.font = `${isActive ? 'bold' : '600'} ${fontSize}px system-ui, sans-serif`;
        taxisChartsCtx.textAlign = 'left';
        
        let metrics = taxisChartsCtx.measureText(label);
        while (metrics.width > maxTextWidth && fontSize > 8.5) {
            fontSize -= 0.5;
            taxisChartsCtx.font = `${isActive ? 'bold' : '600'} ${fontSize}px system-ui, sans-serif`;
            metrics = taxisChartsCtx.measureText(label);
        }
        
        const finalTextX = textX + (isActive ? 5 : 0);
        const finalTextWidth = metrics.width;
        
        if (finalTextX + finalTextWidth <= width - minRightPadding) {
            taxisChartsCtx.fillText(label, finalTextX, markerY + 2);
        }
    }
    
    if (smoothedData.length < 2) {
        if (chartWidth > 50 && legendX < width - minRightPadding) {
            drawLegendItem(legendY, chemotaxisColor, 'Хемотаксис', false);
            drawLegendItem(legendY + legendItemHeight, phototaxisColor, 'Фототаксис', false);
            drawLegendItem(legendY + legendItemHeight * 2, thermotaxisColor, 'Термотаксис', false);
        }
        return;
    }
    
    const drawLine = (data, color, key) => {
        taxisChartsCtx.strokeStyle = color;
        taxisChartsCtx.lineWidth = 2.5;
        taxisChartsCtx.lineCap = 'round';
        taxisChartsCtx.lineJoin = 'round';
        taxisChartsCtx.beginPath();
        
        for (let i = 0; i < data.length; i++) {
            const x = padding.left + ((data[i].time - minTime) / timeRange) * chartWidth;
            const y = height - padding.bottom - data[i][key] * chartHeight;
            
            if (i === 0) {
                taxisChartsCtx.moveTo(x, y);
            } else {
                taxisChartsCtx.lineTo(x, y);
            }
        }
        
        taxisChartsCtx.stroke();
    };
    
    drawLine(smoothedData, chemotaxisColor, 'chemotaxis');
    drawLine(smoothedData, phototaxisColor, 'phototaxis');
    drawLine(smoothedData, thermotaxisColor, 'thermotaxis');
    
    const currentValues = smoothedData.length > 0 ? smoothedData[smoothedData.length - 1] : { chemotaxis: 0, phototaxis: 0, thermotaxis: 0 };
    const isChemoActive = currentValues.chemotaxis > 0.05;
    const isPhotoActive = currentValues.phototaxis > 0.05;
    const isThermoActive = currentValues.thermotaxis > 0.05;
    
    if (chartWidth > 50 && legendX < width - minRightPadding) {
        drawLegendItem(legendY, chemotaxisColor, 'Хемотаксис', isChemoActive);
        drawLegendItem(legendY + legendItemHeight, phototaxisColor, 'Фототаксис', isPhotoActive);
        drawLegendItem(legendY + legendItemHeight * 2, thermotaxisColor, 'Термотаксис', isThermoActive);
    }
}

function animate(currentTime) {
    const deltaTime = currentTime - lastTime;
    
    updateBreathingNoise(deltaTime);
    
    if (deltaTime >= frameTime) {
        lastTime = currentTime - (deltaTime % frameTime);
        
        updateCameraShake();
        updateFocusBlur();
        
        drawMicroscopeView();
        
        ctx.save();
        ctx.translate(cameraShakeX, cameraShakeY);
        
        stimuli.forEach(stim => {
            stim.update();
            stim.draw();
        });
        
        const prevActiveCount = stimuli.filter(s => s.isActive()).length;
        stimuli = stimuli.filter(stim => stim.isActive());
        const currentActiveCount = stimuli.length;
        
        if (appMode === 'student' && prevActiveCount !== currentActiveCount) {
            studentActiveStimuliCount = currentActiveCount;
            if (currentActiveCount === 0) {
                lastAutoHint = '';
                scheduleAutoHint();
            }
        }
        
        infusoria.forEach(inf => {
            inf.reactToStimulus(stimuli);
            inf.update();
            inf.sanityCheck(stimuli);
        });
        
        if (appMode === 'teacher') {
            if (taxisAnalytics.isExperimentActive && !taxisAnalytics.chartsFrozen) {
                taxisAnalytics.update(currentTime, infusoria);
            }
            drawTaxisCharts();
        }
        
        if (appMode === 'student' && Math.random() < 0.01) {
            analyzeAndShowAutoHint();
        }
        
        infusoria.forEach(inf => {
            inf.draw();
        });
        
        ctx.restore();
        ctx.globalAlpha = 1.0;
        
        drawVignette();
        drawBorder();
    }
    
    requestAnimationFrame(animate);
}

const factorNames = {
    'food': 'Їжа',
    'acid': 'Кислота',
    'heat': 'Нагрів',
    'light': 'Освітлення',
    'salt': 'Сіль'
};

const factorDescriptions = {
    'food': 'Додавання їжі: позитивний хемотаксис',
    'acid': 'Додавання кислоти: негативний хемотаксис',
    'heat': 'Увімкнення локального нагріву: термотаксис',
    'light': 'Увімкнення освітлення: фототаксис',
    'salt': 'Зміна концентрації солі: вплив на рух'
};

let activeFactor = null;

const studentAllowedFactors = ['food', 'acid', 'light'];

function updateActiveFactor(factorType) {
    if (appMode === 'student') {
        if (!studentAllowedFactors.includes(factorType)) {
            showStudentHint('Цей фактор доступний тільки в режимі "Вчитель"');
            return;
        }
        
        if (activeFactor === factorType) {
            activeFactor = null;
        } else {
            activeFactor = factorType;
        }
        
        document.querySelectorAll('.factor-btn').forEach(btn => {
            const btnType = btn.id.replace('btn', '').toLowerCase();
            const isActive = activeFactor === btnType;
            btn.classList.toggle('active', isActive);
            btn.setAttribute('aria-pressed', isActive);
        });
    } else {
        const index = teacherActiveFactors.indexOf(factorType);
        if (index > -1) {
            teacherActiveFactors.splice(index, 1);
        } else {
            teacherActiveFactors.push(factorType);
        }
        
        document.querySelectorAll('.factor-btn').forEach(btn => {
            const btnType = btn.id.replace('btn', '').toLowerCase();
            const isActive = teacherActiveFactors.includes(btnType);
            btn.classList.toggle('active', isActive);
            btn.setAttribute('aria-pressed', isActive);
        });
    }
    
    updateActiveFactorDisplay();
}

function updateActiveFactorDisplay() {
    const activeFactorText = document.getElementById('activeFactorText');
    const statusIndicator = document.getElementById('statusIndicator');
    
    if (appMode === 'student') {
        if (statusIndicator) {
            statusIndicator.classList.remove('has-active-factors', 'has-active-factor');
        }
        if (activeFactor) {
            activeFactorText.textContent = factorNames[activeFactor];
            canvas.setAttribute('title', factorDescriptions[activeFactor] + '. Клацніть у полі зору, щоб додати.');
            if (statusIndicator) {
                statusIndicator.classList.add('has-active-factor');
            }
            if (studentHintsEnabled) {
                showStudentHint(`Вибрано: ${factorNames[activeFactor]}. Клацніть у полі зору мікроскопа, щоб додати фактор.`);
            }
        } else {
            activeFactorText.textContent = '—';
            canvas.setAttribute('title', 'Поле зору мікроскопа: клацніть після вибору фактора середовища');
        }
    } else {
        if (teacherActiveFactors.length > 0) {
            const factorsList = teacherActiveFactors.map(f => factorNames[f]).join(', ');
            activeFactorText.textContent = factorsList;
            canvas.setAttribute('title', `Активні фактори: ${factorsList}. Клацніть у полі зору, щоб додати вибрані фактори.`);
            if (statusIndicator) {
                statusIndicator.classList.add('has-active-factors');
            }
        } else {
            activeFactorText.textContent = '—';
            canvas.setAttribute('title', 'Поле зору мікроскопа: виберіть один або кілька факторів та клацніть у полі, щоб додати їх');
            if (statusIndicator) {
                statusIndicator.classList.remove('has-active-factors');
            }
        }
    }
}

function showStudentHint(message) {
    if (appMode === 'student' && studentHintsEnabled) {
        const hintElement = document.getElementById('studentHint');
        hintElement.textContent = message;
        hintElement.className = 'student-hint hint-info';
        hintElement.style.display = 'block';
        setTimeout(() => {
            hintElement.style.display = 'none';
        }, 5000);
    }
}

function showStudentWarning(message) {
    if (appMode === 'student') {
        const hintElement = document.getElementById('studentHint');
        hintElement.textContent = message;
        hintElement.className = 'student-hint hint-warning';
        hintElement.style.display = 'block';
        
        setTimeout(() => {
            if (hintElement.className.includes('hint-warning')) {
                hintElement.style.display = 'none';
            }
        }, 5000);
        
        const warningSound = document.createElement('div');
        warningSound.setAttribute('role', 'alert');
        warningSound.setAttribute('aria-live', 'assertive');
        warningSound.className = 'sr-only';
        warningSound.textContent = 'Попередження: ' + message;
        document.body.appendChild(warningSound);
        
        setTimeout(() => {
            document.body.removeChild(warningSound);
        }, 100);
    }
}

function scheduleAutoHint() {
    if (autoHintTimer) {
        clearTimeout(autoHintTimer);
    }
    
    if (appMode === 'student' && studentHintsEnabled) {
        autoHintTimer = setTimeout(() => {
            analyzeAndShowAutoHint();
        }, 2000);
    }
}

function analyzeAndShowAutoHint() {
    if (appMode !== 'student' || !studentHintsEnabled) return;
    
    const activeStimuli = stimuli.filter(s => s.isActive());
    if (activeStimuli.length === 0) {
        if (lastAutoHint !== 'attention') {
            showStudentHint('Зверніть увагу на рух інфузорій у краплі води');
            lastAutoHint = 'attention';
        }
        return;
    }
    
    let reactingInfusoriaCount = 0;
    let nearStimuliCount = 0;
    
        infusoria.forEach(inf => {
            let isReacting = false;
            let isNearStimulus = false;
            
            for (const stim of activeStimuli) {
                const dx = stim.worldX - inf.worldX;
                const dy = stim.worldY - inf.worldY;
                const dist = Math.sqrt(dx * dx + dy * dy);
                
            if (dist < stim.baseRadius * 1.2) {
                isNearStimulus = true;
            }
            
            if (dist < stim.baseRadius && (Math.abs(inf.curvature - inf.baseCurvature) > 0.01 || inf.lastReactionFrame < 60)) {
                isReacting = true;
            }
            }
            
            if (isReacting) {
                reactingInfusoriaCount++;
            }
            if (isNearStimulus) {
                nearStimuliCount++;
            }
        });
    
    const reactionRatio = reactingInfusoriaCount / infusoria.length;
    const nearRatio = nearStimuliCount / infusoria.length;
    
    if (reactionRatio > 0.25 && activeStimuli.length > 0) {
        const stimType = activeStimuli[0].type;
        let hintText = '';
        
        if (stimType === 'food' && lastAutoHint !== 'food') {
            hintText = 'Спостерігається позитивний хемотаксис: інфузорії рухаються до джерела їжі';
            lastAutoHint = 'food';
        } else if (stimType === 'acid' && lastAutoHint !== 'acid') {
            hintText = 'Спостерігається негативний хемотаксис: інфузорії уникають кислоти';
            lastAutoHint = 'acid';
        } else if (stimType === 'light' && lastAutoHint !== 'light') {
            hintText = 'Спостерігається фототаксис: інфузорії уникають світла';
            lastAutoHint = 'light';
        }
        
        if (hintText) {
            showStudentHint(hintText);
        }
    } else if (activeStimuli.length > 0 && nearRatio > 0.2 && reactionRatio < 0.15 && lastAutoHint !== 'waiting') {
        showStudentHint('Зверніть увагу на рух інфузорій поблизу доданого фактора');
        lastAutoHint = 'waiting';
    } else if (activeStimuli.length > 0 && nearRatio < 0.1 && lastAutoHint !== 'look') {
        showStudentHint('Зверніть увагу на рух інфузорій');
        lastAutoHint = 'look';
    }
}

function updateAppMode(mode) {
    appMode = mode;
    document.body.classList.toggle('mode-student', mode === 'student');
    document.body.classList.toggle('mode-teacher', mode === 'teacher');
    
    const modeStatus = document.getElementById('modeStatus');
    if (modeStatus) {
        modeStatus.textContent = mode === 'student' ? 'Учень' : 'Вчитель';
    }
    
    if (taxisChartsContainer) {
        taxisChartsContainer.style.display = mode === 'teacher' ? 'block' : 'none';
        if (mode === 'teacher') {
            resizeTaxisChartsCanvas();
        }
    }
    
    const modeBadge = document.getElementById('modeBadge');
    if (modeBadge) {
        modeBadge.textContent = mode === 'student' ? 'Учень' : 'Вчитель';
        modeBadge.className = mode === 'student' ? 'mode-badge mode-badge-student' : 'mode-badge mode-badge-teacher';
    }
    
    const teacherControls = document.getElementById('teacherControls');
    if (teacherControls) {
        teacherControls.style.display = mode === 'teacher' ? 'flex' : 'none';
    }
    
    const toggleHintsBtn = document.getElementById('toggleHints');
    if (toggleHintsBtn && mode === 'teacher') {
        toggleHintsBtn.classList.toggle('active', teacherHintsEnabled);
        toggleHintsBtn.setAttribute('aria-pressed', teacherHintsEnabled);
        const toggleText = toggleHintsBtn.querySelector('.toggle-text');
        if (toggleText) {
            toggleText.textContent = teacherHintsEnabled ? 'Підказки: Увімкнено' : 'Підказки: Вимкнено';
        }
    }
    
    if (startExperimentBtn) {
        startExperimentBtn.disabled = mode !== 'teacher';
    }
    if (stopExperimentBtn) {
        stopExperimentBtn.disabled = mode !== 'teacher' || !taxisAnalytics.isExperimentActive;
    }
    if (experimentResult && mode !== 'teacher') {
        experimentResult.style.display = 'none';
    }
    
    if (mode === 'student') {
        if (taxisAnalytics.isExperimentActive) {
            taxisAnalytics.stopExperiment();
        }
        if (!studentAllowedFactors.includes(activeFactor)) {
            activeFactor = null;
        }
        teacherActiveFactors = [];
        updateActiveFactorDisplay();
        showStudentHint('Режим учня: доступні базові фактори середовища');
    } else {
        activeFactor = null;
        teacherActiveFactors = [];
        updateActiveFactorDisplay();
        showStudentHint('');
        const studentHintEl = document.getElementById('studentHint');
        if (studentHintEl) {
            studentHintEl.style.display = 'none';
        }
        document.querySelectorAll('.factor-btn').forEach(btn => {
            btn.classList.remove('active');
            btn.setAttribute('aria-pressed', 'false');
        });
    }
    
    updateFactorButtonsAvailability();
    updateTeacherHintsVisibility();
}

function updateFactorButtonsAvailability() {
    document.querySelectorAll('.factor-btn').forEach(btn => {
        const btnType = btn.id.replace('btn', '').toLowerCase();
        const studentAllowed = btn.getAttribute('data-student-allowed') === 'true';
        const isAllowed = appMode === 'teacher' || studentAllowed;
        const isLocked = appMode === 'student' && !studentAllowed;
        
        btn.classList.toggle('disabled', isLocked);
        btn.disabled = isLocked;
        
        if (appMode === 'teacher') {
            btn.setAttribute('aria-disabled', 'false');
            btn.removeAttribute('disabled');
        } else {
            btn.setAttribute('aria-disabled', isLocked ? 'true' : 'false');
            if (isLocked) {
                btn.disabled = true;
            } else {
                btn.removeAttribute('disabled');
            }
        }
        
        const lockBadge = btn.querySelector('.factor-lock-badge');
        if (lockBadge) {
            if (appMode === 'student' && !studentAllowed) {
                lockBadge.style.display = 'block';
                lockBadge.setAttribute('aria-hidden', 'false');
            } else {
                lockBadge.style.display = 'none';
                lockBadge.setAttribute('aria-hidden', 'true');
            }
        }
        
        if (isLocked && ((appMode === 'student' && activeFactor === btnType) || teacherActiveFactors.includes(btnType))) {
            if (appMode === 'student') {
                activeFactor = null;
                updateActiveFactor(null);
            } else {
                const index = teacherActiveFactors.indexOf(btnType);
                if (index > -1) {
                    teacherActiveFactors.splice(index, 1);
                }
                updateActiveFactorDisplay();
            }
        }
    });
}

canvas.addEventListener('click', (e) => {
    if (appMode === 'student') {
        if (activeFactor) {
            addStimulus(e, activeFactor);
            const statusIndicator = document.getElementById('statusIndicator');
            statusIndicator.setAttribute('aria-label', `Додано ${factorNames[activeFactor]} у точку кліку. Продовжуйте спостереження за реакціями інфузорій.`);
        } else {
            const statusIndicator = document.getElementById('statusIndicator');
            statusIndicator.setAttribute('aria-label', 'Спочатку виберіть фактор середовища з панелі управління.');
        }
    } else {
        if (teacherActiveFactors.length > 0) {
            teacherActiveFactors.forEach(factorType => {
                addStimulus(e, factorType);
            });
            const factorsList = teacherActiveFactors.map(f => factorNames[f]).join(', ');
            const statusIndicator = document.getElementById('statusIndicator');
            statusIndicator.setAttribute('aria-label', `Додано фактори: ${factorsList} у точку кліку.`);
        } else {
            const statusIndicator = document.getElementById('statusIndicator');
            statusIndicator.setAttribute('aria-label', 'Виберіть один або кілька факторів середовища з панелі управління.');
        }
    }
});

document.getElementById('btnFood').addEventListener('click', function() {
    if (!this.disabled) {
        updateActiveFactor('food');
    }
});

document.getElementById('btnAcid').addEventListener('click', function() {
    if (!this.disabled) {
        updateActiveFactor('acid');
    }
});

document.getElementById('btnHeat').addEventListener('click', function() {
    if (!this.disabled) {
        updateActiveFactor('heat');
    }
});

document.getElementById('btnLight').addEventListener('click', function() {
    if (!this.disabled) {
        updateActiveFactor('light');
    }
});

document.getElementById('btnSalt').addEventListener('click', function() {
    if (!this.disabled) {
        updateActiveFactor('salt');
    }
});

const startExperimentBtn = document.getElementById('startExperiment');
const stopExperimentBtn = document.getElementById('stopExperiment');
const experimentResult = document.getElementById('experimentResult');
const resultContent = document.getElementById('resultContent');

startExperimentBtn.addEventListener('click', function() {
    if (appMode !== 'teacher') return;
    
    const activeStimuli = stimuli.filter(s => s.isActive());
    const activeFactorTypes = [...new Set(activeStimuli.map(s => s.type))];
    
    if (activeFactorTypes.length === 0) {
        alert('Спочатку додайте фактори середовища (їжа, світло, кислота або нагрів) та клацніть у полі мікроскопа.');
        return;
    }
    
    taxisAnalytics.startExperiment(Date.now(), activeFactorTypes);
    
    startExperimentBtn.disabled = true;
    stopExperimentBtn.disabled = false;
    startExperimentBtn.classList.add('active');
    stopExperimentBtn.classList.remove('active');
    
    if (experimentResult) {
        experimentResult.style.display = 'none';
    }
    
    const statusIndicator = document.getElementById('statusIndicator');
    if (statusIndicator) {
        const factorsList = activeFactorTypes.map(f => factorNames[f] || f).join(', ');
        statusIndicator.setAttribute('aria-label', `Експеримент розпочато. Активні фактори: ${factorsList}. Дані записуються.`);
    }
});

stopExperimentBtn.addEventListener('click', function() {
    if (appMode !== 'teacher' || !taxisAnalytics.isExperimentActive) return;
    
    const analysis = taxisAnalytics.stopExperiment();
    
    startExperimentBtn.disabled = false;
    stopExperimentBtn.disabled = true;
    startExperimentBtn.classList.remove('active');
    stopExperimentBtn.classList.add('active');
    
    if (resultContent) {
        resultContent.textContent = analysis.conclusion;
        resultContent.setAttribute('aria-label', `Висновки експерименту: ${analysis.conclusion}`);
    }
    
    if (experimentResult) {
        experimentResult.style.display = 'block';
    }
    
    const statusIndicator = document.getElementById('statusIndicator');
    if (statusIndicator) {
        statusIndicator.setAttribute('aria-label', 'Експеримент завершено. Перегляньте висновки нижче.');
    }
});

document.getElementById('modeStudent').addEventListener('click', function() {
    document.querySelectorAll('.mode-btn').forEach(btn => {
        btn.classList.remove('active');
        btn.setAttribute('aria-pressed', 'false');
    });
    this.classList.add('active');
    this.setAttribute('aria-pressed', 'true');
    updateAppMode('student');
});

document.getElementById('modeTeacher').addEventListener('click', function() {
    document.querySelectorAll('.mode-btn').forEach(btn => {
        btn.classList.remove('active');
        btn.setAttribute('aria-pressed', 'false');
    });
    this.classList.add('active');
    this.setAttribute('aria-pressed', 'true');
    updateAppMode('teacher');
});

document.querySelectorAll('.zoom-btn').forEach(btn => {
    btn.addEventListener('click', function() {
        document.querySelectorAll('.zoom-btn').forEach(b => {
            b.classList.remove('active');
            b.setAttribute('aria-pressed', 'false');
        });
        this.classList.add('active');
        this.setAttribute('aria-pressed', 'true');
        zoomLevel = parseInt(this.dataset.zoom);
    });
});

const focusSlider = document.getElementById('focusSlider');
const focusValueDisplay = document.getElementById('focusValue');

focusSlider.addEventListener('input', function() {
    focusValue = parseInt(this.value);
    focusValueDisplay.textContent = focusValue + '%';
});

const toggleHintsBtn = document.getElementById('toggleHints');
if (toggleHintsBtn) {
    toggleHintsBtn.addEventListener('click', function() {
        toggleTeacherHints();
    });
}

function toggleTeacherHints() {
    teacherHintsEnabled = !teacherHintsEnabled;
    updateTeacherHintsVisibility();
    
    const toggleBtn = document.getElementById('toggleHints');
    if (toggleBtn) {
        const toggleText = toggleBtn.querySelector('.toggle-text');
        if (toggleText) {
            toggleText.textContent = teacherHintsEnabled ? 'Підказки: Увімкнено' : 'Підказки: Вимкнено';
        }
        toggleBtn.setAttribute('aria-pressed', teacherHintsEnabled);
        toggleBtn.classList.toggle('active', teacherHintsEnabled);
    }
}

function updateTeacherHintsVisibility() {
    if (appMode === 'teacher') {
        const hintsElements = document.querySelectorAll('.control-hint, .factor-hint');
        hintsElements.forEach(el => {
            if (teacherHintsEnabled) {
                el.style.display = '';
                if (el.hasAttribute('data-original-display')) {
                    el.style.display = el.getAttribute('data-original-display');
                }
            } else {
                if (!el.hasAttribute('data-original-display')) {
                    el.setAttribute('data-original-display', el.style.display || '');
                }
                el.style.display = 'none';
            }
        });
        
        const titles = document.querySelectorAll('[title]');
        titles.forEach(el => {
            if (teacherHintsEnabled) {
                const originalTitle = el.getAttribute('data-original-title');
                if (originalTitle) {
                    el.setAttribute('title', originalTitle);
                }
            } else {
                if (!el.hasAttribute('data-original-title')) {
                    el.setAttribute('data-original-title', el.getAttribute('title') || '');
                }
                el.removeAttribute('title');
            }
        });
    } else {
        const hintsElements = document.querySelectorAll('.control-hint, .factor-hint');
        hintsElements.forEach(el => {
            if (el.hasAttribute('data-original-display')) {
                el.style.display = el.getAttribute('data-original-display');
            } else {
                el.style.display = '';
            }
        });
        
        const titles = document.querySelectorAll('[data-original-title]');
        titles.forEach(el => {
            const originalTitle = el.getAttribute('data-original-title');
            if (originalTitle) {
                el.setAttribute('title', originalTitle);
            }
        });
    }
}

updateAppMode('student');
updateFactorButtonsAvailability();
updateTeacherHintsVisibility();
initInfusoria();
requestAnimationFrame(animate);