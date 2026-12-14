package main

import (
	"strings"
	"testing"
)

func TestProportionsFollowStrokeDensity(t *testing.T) {
	for _, tc := range []struct{ name, space string }{
		{"뫈로", "entry"}, {"로뫈", "exit"},
		{"류뫈로", "middle"}, {"류로뫈", "exit"},
		{"로뮤", ""}, {"로-뫈", ""}, {"루뫈A", ""}, {"뫈", ""},
	} {
		for style := range styles {
			p := autographPrompt(tc.name, style)
			want := "more room at the "
			if strings.Contains(p, want) != (tc.space != "") ||
				(tc.space != "" && !strings.Contains(p, want+tc.space)) {
				t.Errorf("%s %s: expected extra space at %q", tc.name, style, tc.space)
			}
			if strings.Contains(p, "middle third") || strings.Contains(p, "share strokes across") {
				t.Error("fixed slots or forced stroke sharing")
			}
		}
	}
}

func TestPenLiftAtRiskyBoundaries(t *testing.T) {
	for _, tc := range []struct{ name, lift string }{
		{"뫈루", "before the exit"}, // separate a final elbow from the next low bar
		{"뫄루", "before the exit"}, // keep the right tick independent
		{"쥐뫈", "before the exit"}, // leave room to start a dense syllable
		{"뮈라루", "before the exit"},
		{"뫈루뮤", "before the middle"}, {"뮤-루", "before the exit"},
		{"루뮤", ""}, {"Rae", ""}, {"뮈", ""},
	} {
		for style := range styles {
			p := autographPrompt(tc.name, style)
			if strings.Contains(p, "Lift before") != (tc.lift != "") ||
				(tc.lift != "" && !strings.Contains(p, "Lift "+tc.lift)) {
				t.Errorf("%s %s: expected lift %q", tc.name, style, tc.lift)
			}
		}
	}
	if p := autographPrompt("뫈루", "bold"); !strings.Contains(p, "extend the horizontal bar at the exit") {
		t.Error("a long sweep from the entry would run into the exit")
	}
}

func TestCompoundVowelRetainsItsOwnBranch(t *testing.T) {
	for _, r := range []rune{'곽', '뫈', '환', '솨'} {
		p := motion(r)
		if !strings.Contains(p, "one short tick pointing up") || !strings.Contains(p, "separate right-facing tick") {
			t.Errorf("lost part of compound vowel for %c", r)
		}
	}
	for _, r := range []rune{'괸', '휜', '훤', '묘'} {
		if strings.Contains(motion(r), "separate right-facing tick") {
			t.Errorf("invented right branch for %c", r)
		}
	}
}

func TestLatinPairAndLongerNameHaveDifferentRhythms(t *testing.T) {
	for _, tc := range []struct{ name, want string }{
		{"QZ", "two initials"}, {"Qora", "compact cursive"},
		{"Qi", "compact cursive"}, {"Q", ""}, {"Q루", ""}, {"루Q", ""},
	} {
		p := autographPrompt(tc.name, "neat")
		for _, cue := range []string{"two initials", "compact cursive"} {
			if strings.Contains(p, cue) != (cue == tc.want) {
				t.Errorf("%s: wrong treatment for %s", tc.name, cue)
			}
		}
	}
}

func TestKeepKoreanDetailsSeparate(t *testing.T) {
	for _, tc := range []struct {
		syllable rune
		detail   string
	}{
		{'흘', "one oval"}, {'밀', "no extra top stroke"},
		{'즤', "short legs"}, {'휸', "two drops"},
		{'뮌', "one drop"}, {'먀', "two right ticks"}, {'혀', "two left ticks"},
	} {
		if !strings.Contains(motion(tc.syllable), tc.detail) {
			t.Errorf("%c lost %q", tc.syllable, tc.detail)
		}
	}
}

func TestRespectEachWordBoundaryWithoutBreakingCursive(t *testing.T) {
	for _, tc := range []struct {
		name  string
		lifts int
	}{
		{"뮤-루'로", 2}, {"뮤-루Q", 2}, {"Qorina", 0}, {"Qorina Vale", 1},
		{"루뮤로", 0}, {"뮤루-로", 1}, {"A루Q", 2},
	} {
		p := autographPrompt(tc.name, "neat")
		if got := strings.Count(p, "Lift before"); got != tc.lifts {
			t.Errorf("%s has %d lifts, want %d", tc.name, got, tc.lifts)
		}
	}
}
