<label class="fld"><span>{{ __('Name') }}</span><input name="name" value="{{ $t->name ?? '' }}" required maxlength="200"></label>
<label class="fld"><span>{{ __('Name (English)') }}</span><input name="name_en" value="{{ $t->name_en ?? '' }}" maxlength="200"></label>
<label class="fld"><span>{{ __('Mobile number') }}</span><input name="phone" value="{{ $t->phone ?? '' }}" inputmode="tel" required maxlength="20"></label>
<input type="hidden" name="teaches" value="1">
<div class="fld picks"><span>{{ __('Subjects') }}</span>@forelse ($subjects as $s)<label class="check"><input type="checkbox" name="subjects[]" value="{{ $s->id }}" @checked(isset($t) && $t->subjects->contains($s))> {{ $s->t('name') }}</label>@empty<small>{{ __('No subjects yet. Begin with the first one.') }}</small>@endforelse</div>
